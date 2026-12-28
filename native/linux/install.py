#!/usr/bin/python3 -I
"""User-only Edge Stable registration. Run with the Ubuntu system Python."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import tempfile

NAME = "io.github.goodday0721.rivu_dev"
ORIGIN = "chrome-extension://bjnpegckepbnjppipgalmghbopibmoje/"
FILES = ("host.py", "install.py")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def check(path):
    if path.is_symlink() or (path.exists() and not path.is_file()):
        raise ValueError(f"Unsafe file: {path}")
    return path.read_bytes() if path.exists() else None


def write(path, data, old):
    if check(path) != old:
        raise ValueError(f"File changed: {path}")
    if data is None:
        path.unlink()
        return
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        temp = Path(f.name)
        try:
            f.write(data)
            f.close()
            temp.chmod(0o700 if path.suffix == ".py" else 0o600)
            if old is None:
                os.link(temp, path)
            else:
                os.replace(temp, path)
        finally:
            temp.unlink(missing_ok=True)


def setup(home, remove):
    folder = home / ".local/share/rivu-dev"
    reg = home / ".config/microsoft-edge/NativeMessagingHosts" / (NAME + ".json")
    for directory in (folder, reg.parent):
        for p in (*reversed(directory.parents), directory):
            if p.is_symlink() or (p.exists() and not p.is_dir()):
                raise ValueError(f"Unsafe directory: {p}")
    manifest = json.dumps(dict(name=NAME, description="Rivu GNOME development host",
                               path=str(folder / "host.py"), type="stdio",
                               allowed_origins=[ORIGIN]), indent=2).encode()
    ledger = folder / "rivu-v1.json"
    paths = [folder / name for name in FILES]
    old = {p: check(p) for p in [*paths, ledger, reg]}
    if old[ledger] is None:
        if folder.exists() or old[reg] is not None:
            raise ValueError("Existing directory or registration is not owned by Rivu")
        if remove:
            return
    else:
        hashes = json.loads(old[ledger])
        if (not isinstance(hashes, dict) or set(hashes) != set(FILES)
                or old[reg] not in (None, manifest)
                or any(old[p] is not None and digest(old[p]) != hashes[p.name] for p in paths)):
            raise ValueError("Modified installation or another registration; leaving files untouched")

    if remove:
        new = dict.fromkeys([reg, *paths, ledger])
    else:
        from gi.repository import Gio
        source = Gio.SettingsSchemaSource.get_default()
        if not source or not source.lookup("org.gnome.system.proxy", True):
            raise ValueError("GNOME proxy schema missing")
        new = {p: Path(__file__).with_name(p.name).read_bytes() for p in paths}
        new[ledger] = json.dumps({p.name: digest(new[p]) for p in paths}).encode()
        new[reg] = manifest
        reg.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        folder.mkdir(mode=0o700, parents=True, exist_ok=old[ledger] is not None)
    done = []
    try:
        for path, data in new.items():
            if old[path] != data:
                write(path, data, old[path])
                done.append(path)
    except Exception:
        for path in reversed(done):
            write(path, old[path], new[path])
        if not remove and old[ledger] is None:
            folder.rmdir()
        raise
    if remove and not any(folder.iterdir()):
        folder.rmdir()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--remove", action="store_true")
    args = parser.parse_args()
    if os.geteuid() == 0:
        parser.error("Run as your normal desktop user without sudo")
    try:
        setup(Path.home().absolute(), args.remove)
    except (OSError, ImportError, ValueError) as error:
        parser.error(str(error))
    print("Rivu GNOME host removed" if args.remove else "Rivu GNOME host installed")
