#!/usr/bin/env python3
"""启动 GeneT Research Web 原型。

用法:
  cd /Users/bovin/Projects/hermes-research
  source .venv/bin/activate   # 已 pip install -e ".[all]"
  python web-prototype/run.py --host 0.0.0.0 --port 8088
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
PROTO_ROOT = Path(__file__).resolve().parent
# 仓库根：导入 hermes / run_agent；原型根：导入 server.*
for p in (REPO_ROOT, PROTO_ROOT):
    if str(p) not in sys.path:
        sys.path.insert(0, str(p))


def main() -> None:
    parser = argparse.ArgumentParser(description="GeneT Research Web Prototype")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8088)
    parser.add_argument("--reload", action="store_true")
    args = parser.parse_args()

    try:
        import uvicorn
    except ImportError:
        print(
            "请先安装: pip install 'uvicorn[standard]' fastapi python-multipart",
            file=sys.stderr,
        )
        sys.exit(1)

    if args.reload:
        uvicorn.run(
            "server.app:app",
            host=args.host,
            port=args.port,
            reload=True,
            app_dir=str(PROTO_ROOT),
        )
    else:
        from server.app import app

        uvicorn.run(app, host=args.host, port=args.port)



if __name__ == "__main__":
    main()
