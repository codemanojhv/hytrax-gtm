from __future__ import annotations

import argparse
import importlib.util
from pathlib import Path
import subprocess
import sys

from .reach import AgentReachAdapter, evidence_json


def main() -> int:
    parser = argparse.ArgumentParser(description="Hytrax GTM research service diagnostics")
    parser.add_argument("command", choices=("doctor", "read"), help="diagnostic command")
    parser.add_argument("url", nargs="?", help="public URL for the read command")
    args = parser.parse_args()

    if args.command == "doctor":
        print(f"python: {sys.version.split()[0]}")
        print(f"agent_reach_importable: {importlib.util.find_spec('agent_reach') is not None}")
        try:
            executable = Path(sys.executable).with_name("agent-reach.exe")
            result = subprocess.run([str(executable), "doctor"], check=False, text=True)
        except OSError as error:
            print(f"agent_reach_doctor_error: {error}")
            return 1
        return result.returncode

    if not args.url:
        parser.error("read requires a public URL")
    print(evidence_json(AgentReachAdapter().read_public(args.url)))
    return 0

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
