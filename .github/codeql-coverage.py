"""Require CodeQL to archive every checked-in Java file at its original path."""

import os
import subprocess
from pathlib import Path
from zipfile import ZipFile


def git(*args):
    return subprocess.check_output(["git", "--no-replace-objects", *args])


revision = os.environ["GITHUB_SHA"]
paths = git("ls-tree", "-rz", "--name-only", revision).split(b"\0")
sources = [os.fsdecode(path) for path in paths if path.endswith(b".java")]
if not sources:
    raise SystemExit("No Java sources found in the commit")

database = Path(os.environ["JAVA_DB"])
if not database.is_absolute():
    raise SystemExit("No Java database from CodeQL")

with ZipFile(database / "src.zip") as archive:
    entries = set(archive.namelist())
    for source in sources:
        entry = (Path.cwd() / source).as_posix().lstrip("/")
        if entry not in entries or archive.read(entry) != git("cat-file", "blob", f"{revision}:{source}"):
            raise SystemExit(f"CodeQL missed or changed a Java source: {ascii(source)}")

print(f"Verified {len(sources)} Java sources against the commit")
