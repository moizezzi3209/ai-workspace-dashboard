import json
import os
import shutil
import sqlite3
import subprocess
import threading
import time
import uuid
import webbrowser
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse
import local_index

BASE = Path(__file__).resolve().parent
DATA = BASE / 'data'
DATA.mkdir(exist_ok=True)
DB = DATA / 'workspace.sqlite3'
PROVIDERS = {'ChatGPT': 'https://chatgpt.com/', 'Claude': 'https://claude.ai/', 'Gemini': 'https://gemini.google.com/'}
AGENTS = ['Codex', 'Claude Code', 'Antigravity', 'Gemini CLI', 'VS Code', 'Other']
SYNC_LOCK = threading.Lock()
SYNC_STATUS = {'message':'Waiting for first sync'}


@contextmanager
def connect():
    db = sqlite3.connect(DB)
    db.row_factory = sqlite3.Row
    try:
        with db:
            yield db
    finally:
        db.close()


def initialize():
    with connect() as db:
        db.executescript('''
        CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY, name TEXT NOT NULL, browser TEXT DEFAULT 'Default', executable TEXT DEFAULT '', directory TEXT DEFAULT '');
        CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, profile TEXT NOT NULL, name TEXT NOT NULL, path TEXT NOT NULL, agent TEXT DEFAULT 'Other', notes TEXT DEFAULT '', updated TEXT, UNIQUE(profile,path));
        CREATE TABLE IF NOT EXISTS chats(id TEXT PRIMARY KEY, profile TEXT NOT NULL, provider TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, url TEXT DEFAULT '', updated TEXT);
        ''')
        db.executemany('INSERT OR IGNORE INTO profiles(id,name) VALUES (?,?)', [('personal','Personal'),('work','Work')])


def sync_local():
    if not SYNC_LOCK.acquire(blocking=False):
        return {'message':'Sync is already running.'}
    try:
        with connect() as db:
            result = local_index.sync(db)
        write_snapshots()
        SYNC_STATUS.clear()
        SYNC_STATUS.update(result, message='Local history indexed', time=stamp())
        return dict(SYNC_STATUS)
    except Exception as exc:
        SYNC_STATUS.update(message='Sync failed: '+str(exc))
        return dict(SYNC_STATUS)
    finally:
        SYNC_LOCK.release()


def write_snapshots():
    folder = DATA / 'snapshots'
    folder.mkdir(exist_ok=True)
    with connect() as db:
        for p in rows(db,'SELECT id,name FROM profiles'):
            snapshot = {
                'format':'ai-workspace-v1', 'workspaceId':p['id'], 'name':p['name'],
                'projects':rows(db,'SELECT * FROM projects WHERE profile=? ORDER BY id',(p['id'],)),
                'chats':rows(db,'SELECT * FROM chats WHERE profile=? ORDER BY id',(p['id'],))
            }
            content = json.dumps(snapshot,ensure_ascii=False,indent=2)
            target = folder / (p['id']+'.json')
            if target.exists() and target.read_text(encoding='utf-8') == content:
                continue
            temp = target.with_suffix('.tmp')
            temp.write_text(content,encoding='utf-8')
            temp.replace(target)


def sync_loop():
    while True:
        sync_local()
        time.sleep(300)


def stamp():
    return time.strftime('%Y-%m-%dT%H:%M:%S')


def ident():
    return uuid.uuid4().hex


def rows(db, sql, args=()):
    return [dict(r) for r in db.execute(sql, args)]


def valid_profile(db, profile):
    row = db.execute('SELECT * FROM profiles WHERE id=?', (profile,)).fetchone()
    if not row:
        raise ValueError('Choose a profile first.')
    return dict(row)


def safe_url(value):
    value = (value or '').strip()
    if value and urlparse(value).scheme not in ('https', 'http'):
        raise ValueError('Use an http or https conversation link.')
    return value


def import_items(provider, filename, content):
    """Read common ChatGPT and Claude JSON exports, or a plain text document."""
    if not filename.lower().endswith('.json'):
        return [{'title': Path(filename).stem, 'body': content, 'updated': stamp()}]
    data = json.loads(content)
    if isinstance(data, dict):
        data = data.get('conversations', data.get('chats', [data]))
    if not isinstance(data, list):
        raise ValueError('Expected a list of conversations in JSON.')
    result = []
    for item in data:
        if not isinstance(item, dict):
            continue
        messages = []
        if isinstance(item.get('mapping'), dict):
            nodes = [n.get('message') for n in item['mapping'].values() if isinstance(n, dict) and n.get('message')]
            nodes.sort(key=lambda m: m.get('create_time') or 0)
            for message in nodes:
                author = message.get('author') or {}
                body = message.get('content') or {}
                parts = body.get('parts', []) if isinstance(body, dict) else [body]
                value = '\n'.join(p if isinstance(p,str) else json.dumps(p,ensure_ascii=False) for p in parts)
                if value.strip():
                    messages.append(f"{author.get('role','message')}: {value}")
        else:
            for message in item.get('chat_messages', item.get('messages', [])):
                if not isinstance(message, dict):
                    continue
                value = message.get('text') or message.get('content') or ''
                if not isinstance(value,str):
                    value = json.dumps(value,ensure_ascii=False)
                if value:
                    messages.append(f"{message.get('sender',message.get('role','message'))}: {value}")
        if messages:
            updated = item.get('updated_at') or item.get('update_time') or item.get('created_at') or stamp()
            if isinstance(updated,(float,int)):
                updated = time.strftime('%Y-%m-%dT%H:%M:%S', time.localtime(updated))
            result.append({'title': item.get('title') or item.get('name') or Path(filename).stem, 'body': '\n\n'.join(messages), 'updated': str(updated)})
    if not result:
        raise ValueError('No supported messages found. Try a .txt or .md export, or paste the conversation.')
    return result


def discover(root):
    root = Path(root).expanduser().resolve()
    if not root.is_dir():
        raise ValueError('Folder does not exist.')
    found = []
    skip = {'.git','node_modules','.venv','venv','dist','build','__pycache__','$recycle.bin'}
    for current, dirs, _ in os.walk(root):
        path = Path(current)
        depth = len(path.relative_to(root).parts)
        if '.git' in dirs or (path / '.git').is_file():
            found.append(str(path))
            dirs[:] = []
        else:
            dirs[:] = [d for d in dirs if d.lower() not in skip and not d.startswith('.') and not (path/d).is_symlink()] if depth < 3 else []
        if len(found) >= 200:
            break
    return found


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send_json(self, obj, status=200):
        data = json.dumps(obj,ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type','application/json; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        route = urlparse(self.path)
        if route.path == '/api/state':
            with connect() as db:
                self.send_json({'profiles': rows(db,'SELECT * FROM profiles ORDER BY rowid'), 'projects': rows(db,'SELECT * FROM projects ORDER BY updated DESC'), 'chats': rows(db,'SELECT * FROM chats ORDER BY updated DESC'), 'agents': AGENTS, 'sync':dict(SYNC_STATUS)})
            return
        files = {'/': ('index.html','text/html'), '/app.js': ('app.js','text/javascript'), '/style.css': ('style.css','text/css')}
        if route.path not in files:
            self.send_error(404)
            return
        filename, mime = files[route.path]
        data = (BASE / filename).read_bytes()
        self.send_response(200)
        self.send_header('Content-Type',mime + '; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        try:
            result = {'ok':True}
            size = int(self.headers.get('Content-Length','0'))
            if size > 64 * 1024 * 1024:
                raise ValueError('Import is too large. Use a file under 64 MB.')
            payload = json.loads(self.rfile.read(size) or b'{}')
            route = urlparse(self.path).path
            with connect() as db:
                profile = payload.get('profile','')
                if route == '/api/profile':
                    name = payload.get('name','').strip()
                    if not name: raise ValueError('Enter a profile name.')
                    if profile:
                        valid_profile(db,profile)
                        db.execute('UPDATE profiles SET name=?,browser=?,executable=?,directory=? WHERE id=?',(name,payload.get('browser','Default'),payload.get('executable','').strip(),payload.get('directory','').strip(),profile))
                    else:
                        db.execute('INSERT INTO profiles VALUES (?,?,?,?,?)',(ident(),name,payload.get('browser','Default'),payload.get('executable','').strip(),payload.get('directory','').strip()))
                else:
                    settings = valid_profile(db,profile)
                    if route == '/api/launch':
                        url = PROVIDERS.get(payload.get('provider'))
                        if not url: raise ValueError('Unknown service.')
                        executable = settings['executable']
                        if executable:
                            if not Path(executable).is_file(): raise ValueError('Browser executable was not found. Edit the profile settings.')
                            args = [executable]
                            directory = settings['directory']
                            if directory and settings['browser'] in ('Chrome','Edge'):
                                args.append('--profile-directory=' + directory)
                            elif directory and settings['browser'] == 'Firefox':
                                args.extend(['-P',directory])
                            subprocess.Popen(args + [url])
                        else:
                            webbrowser.open(url)
                    elif route == '/api/sync':
                        result = sync_local()
                    elif route == '/api/move':
                        table = {'chat':'chats','project':'projects'}.get(payload.get('type'))
                        if not table: raise ValueError('Unknown item type.')
                        target = payload.get('target','')
                        valid_profile(db,target)
                        db.execute(f'UPDATE {table} SET profile=? WHERE id=? AND profile=?',(target,payload.get('id'),profile))
                    elif route == '/api/scan':
                        paths = discover(payload.get('path','')) if payload.get('path','').strip() else []
                        self.send_json({'paths':paths})
                        return
                    elif route == '/api/project':
                        path = Path(payload.get('path','')).expanduser().resolve()
                        if not path.is_dir(): raise ValueError('Choose an existing project folder.')
                        name = payload.get('name','').strip() or path.name
                        db.execute('INSERT INTO projects VALUES (?,?,?,?,?,?,?) ON CONFLICT(profile,path) DO UPDATE SET name=excluded.name,agent=excluded.agent,notes=excluded.notes,updated=excluded.updated',(payload.get('id') or ident(),profile,name,str(path),payload.get('agent','Other'),payload.get('notes',''),stamp()))
                    elif route == '/api/open-folder':
                        path = Path(payload.get('path',''))
                        if not path.is_dir(): raise ValueError('Folder no longer exists.')
                        if os.name == 'nt': os.startfile(str(path))
                        else: subprocess.Popen(['xdg-open',str(path)])
                    elif route == '/api/open-agent':
                        path = Path(payload.get('path',''))
                        if not path.is_dir(): raise ValueError('Folder no longer exists.')
                        command = {'Codex':'codex','Claude Code':'claude','Antigravity':'agy','Gemini CLI':'gemini','VS Code':'code'}.get(payload.get('agent'))
                        executable = shutil.which(command) if command else None
                        if not executable:
                            raise ValueError('This agent command is not available on PATH. Open the folder in your existing desktop app instead.')
                        if os.name == 'nt' and command != 'code':
                            subprocess.Popen(['cmd.exe','/k',command],cwd=str(path),creationflags=subprocess.CREATE_NEW_CONSOLE)
                        elif os.name == 'nt' and executable.lower().endswith(('.cmd','.bat')):
                            subprocess.Popen(['cmd.exe','/c','code','.'],cwd=str(path),creationflags=subprocess.CREATE_NO_WINDOW)
                        else:
                            subprocess.Popen([executable,'.'] if command == 'code' else [executable],cwd=str(path))
                    elif route == '/api/chat':
                        title = payload.get('title','').strip()
                        body = payload.get('body','').strip()
                        if not title or not body: raise ValueError('Enter a title and conversation text.')
                        db.execute('INSERT INTO chats VALUES (?,?,?,?,?,?,?)',(ident(),profile,payload.get('provider','Other'),title,body,safe_url(payload.get('url')),stamp()))
                    elif route == '/api/import':
                        items = import_items(payload.get('provider','Other'),payload.get('filename',''),payload.get('content',''))
                        for item in items:
                            db.execute('INSERT INTO chats VALUES (?,?,?,?,?,?,?)',(ident(),profile,payload.get('provider','Other'),str(item['title']),item['body'],'',item['updated']))
                        result = {'count':len(items)}
                    elif route == '/api/delete':
                        table = {'chat':'chats','project':'projects'}.get(payload.get('type'))
                        if not table: raise ValueError('Unknown item type.')
                        db.execute(f'DELETE FROM {table} WHERE id=? AND profile=?',(payload.get('id'),profile))
                    else:
                        self.send_json({'error':'Unknown action.'},404)
                        return
            if route in ('/api/project','/api/chat','/api/import','/api/delete','/api/move','/api/profile'):
                write_snapshots()
            self.send_json(result)
        except (ValueError, OSError, TypeError, KeyError, sqlite3.Error) as exc:
            self.send_json({'error':str(exc)},400)


if __name__ == '__main__':
    initialize()
    threading.Thread(target=sync_loop,daemon=True).start()
    server = ThreadingHTTPServer(('127.0.0.1',0),Handler)
    address = f'http://127.0.0.1:{server.server_port}/'
    print('AI Workspace Dashboard is running. Keep this window open. Press Ctrl+C to stop.')
    print(address)
    threading.Timer(0.7, lambda: webbrowser.open(address)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
