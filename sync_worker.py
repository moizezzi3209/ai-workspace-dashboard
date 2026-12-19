"""Refresh local workspace snapshots until Stop Sync.cmd is used."""
import os
import time
from pathlib import Path
import server

data = server.DATA
stop = data / 'stop-sync'
pid = data / 'sync-worker.pid'


def main():
    if pid.exists():
        try:
            existing = int(pid.read_text().strip())
            if os.name == 'nt':
                import subprocess
                result = subprocess.run(['tasklist','/FI',f'PID eq {existing}','/NH'],capture_output=True,text=True)
                if str(existing) in result.stdout:
                    return
            else:
                os.kill(existing,0)
                return
        except (ValueError,OSError):
            pass
    stop.unlink(missing_ok=True)
    pid.write_text(str(os.getpid()),encoding='utf-8')
    try:
        server.initialize()
        while not stop.exists():
            server.sync_local()
            for _ in range(60):
                if stop.exists():
                    break
                time.sleep(5)
    finally:
        pid.unlink(missing_ok=True)
        stop.unlink(missing_ok=True)


if __name__ == '__main__':
    main()
