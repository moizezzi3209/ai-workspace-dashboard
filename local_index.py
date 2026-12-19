"""Index visible local coding messages and project notes into the dashboard."""
import hashlib
import json
import os
import shutil
import subprocess
from pathlib import Path


def stable_id(value):
    return hashlib.sha256(value.encode('utf-8')).hexdigest()[:32]


def visible_text(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return '\n'.join(str(x.get('text','')) for x in content
                         if isinstance(x,dict) and x.get('type') in ('text','input_text','output_text'))
    return ''


def read_log(path, source):
    if path.suffix == '.zst':
        node = shutil.which('node')
        if not node:
            raise ValueError('Node 24 or newer is needed for compressed sessions.')
        script = "const fs=require('node:fs'),z=require('node:zlib');process.stdout.write(z.zstdDecompressSync(fs.readFileSync(process.argv[1])))"
        raw = subprocess.run([node,'-e',script,str(path)],capture_output=True,check=True,timeout=45).stdout.decode('utf-8',errors='replace')
    else:
        raw = path.read_text(encoding='utf-8',errors='replace')
    messages, cwd, title = [], '', ''
    for line in raw.splitlines():
        try:
            record = json.loads(line)
        except (ValueError, TypeError):
            continue
        if source == 'Codex':
            payload = record.get('payload') or {}
            if record.get('type') == 'session_meta':
                cwd = payload.get('cwd','')
            if record.get('type') != 'response_item' or payload.get('type') != 'message':
                continue
            role = payload.get('role')
            if payload.get('channel') == 'analysis':
                continue
            body = visible_text(payload.get('content'))
        else:
            if record.get('type') not in ('user','assistant'):
                continue
            cwd = record.get('cwd') or cwd
            role = record.get('type')
            body = visible_text((record.get('message') or {}).get('content'))
        if role not in ('user','assistant') or not body.strip():
            continue
        if role == 'user' and not title:
            title = ' '.join(body.split())[:100]
        messages.append(role.capitalize()+': '+body)
    return '\n\n'.join(messages), cwd, title


def candidates(home):
    for base, source in [(home/'.codex/sessions','Codex'),(home/'.claude/projects','Claude Code')]:
        if base.is_dir():
            for path in base.rglob('*'):
                if path.is_file() and path.suffix.lower() in ('.jsonl','.zst'):
                    yield path, source
    brain = home/'.gemini/antigravity/brain'
    if brain.is_dir():
        generic = {'license.md','privacy.md','readme.md','changelog.md'}
        for path in brain.rglob('*.md'):
            if path.is_file() and path.name.lower() not in generic:
                yield path, 'Antigravity notes'


def sync(db, home=None):
    home = home or Path.home()
    db.execute('CREATE TABLE IF NOT EXISTS index_sources(path TEXT PRIMARY KEY, signature TEXT NOT NULL, chat_id TEXT NOT NULL)')
    db.execute("INSERT OR IGNORE INTO profiles(id,name) VALUES ('inbox','Local inbox')")
    added, updated, skipped = 0, 0, 0
    for path, source in candidates(home):
        try:
            stat = path.stat()
            signature = str(stat.st_mtime_ns)+':'+str(stat.st_size)
            old = db.execute('SELECT * FROM index_sources WHERE path=?',(str(path),)).fetchone()
            if old and old['signature'] == signature:
                continue
            if source == 'Antigravity notes':
                body, cwd, title = path.read_text(encoding='utf-8',errors='replace'), '', path.stem+' · '+path.parent.name[:8]
            else:
                body, cwd, title = read_log(path,source)
            if not body.strip():
                skipped += 1
                continue
            title = title or source+' · '+path.stem[:45]
            updated_at = __import__('datetime').datetime.fromtimestamp(stat.st_mtime).isoformat(timespec='seconds')
            chat_id = old['chat_id'] if old else stable_id('chat:'+str(path))
            if old:
                db.execute('UPDATE chats SET title=?,body=?,updated=? WHERE id=?',(title,body,updated_at,chat_id))
                updated += 1
            else:
                db.execute('INSERT OR IGNORE INTO chats VALUES (?,?,?,?,?,?,?)',(chat_id,'inbox',source,title,body,'',updated_at))
                added += 1
            db.execute('INSERT OR REPLACE INTO index_sources VALUES (?,?,?)',(str(path),signature,chat_id))
            if cwd and Path(cwd).is_dir():
                project_id = stable_id('project:'+cwd)
                db.execute('INSERT OR IGNORE INTO projects VALUES (?,?,?,?,?,?,?)',(project_id,'inbox',Path(cwd).name,cwd,source,'Discovered from a local coding session.',updated_at))
        except (OSError,ValueError,TypeError,KeyError,subprocess.SubprocessError):
            skipped += 1
    return {'added':added,'updated':updated,'skipped':skipped}
