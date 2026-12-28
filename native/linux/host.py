#!/usr/bin/python3 -I
"""Read-only GNOME proxy adapter for Rivu development builds."""
import ipaddress
import json
import os
import re
import struct
import sys

ORIGIN = "chrome-extension://bjnpegckepbnjppipgalmghbopibmoje/"
SCHEMA = "org.gnome.system.proxy"
LOCAL = "127.0.0.1"


def valid(entry):
    if not isinstance(entry, str) or not entry.isascii() or not 0 < len(entry) <= 512:
        return False
    if entry in ("::1", "[::1]"):
        return True
    if "/" in entry or re.fullmatch(r"[0-9.]+", entry):
        try:
            if "/" not in entry:
                return str(ipaddress.IPv4Address(entry)) == entry
            network = ipaddress.IPv4Network(entry)
            return network.prefixlen > 0 and str(network) == entry
        except ValueError:
            return False
    # Do not reinterpret leading dots, arbitrary globs or port qualifiers.
    name = entry.removeprefix("*.")
    labels = name.split(".")
    return (len(name) <= 253 and (entry == name or len(labels) > 1)
            and not re.fullmatch(r"(?:[0-9]+|0x[0-9a-f]+)", labels[-1].lower())
            and all(re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", x.lower())
                    for x in labels))


def unsupported(reason):
    return dict(v=1, kind="unsupported", reason=reason)


def snapshot(settings, children=None):
    try:
        mode = settings.get_string("mode")
        if mode == "none":
            return dict(v=1, kind="off")
        if mode == "auto":
            return unsupported("automatic")
        child_for = settings.get_child if children is None else children.__getitem__
        http = child_for("http")
        port = http.get_int("port")

        def endpoint(name):
            child = child_for(name)
            return child.get_string("host"), child.get_int("port")

        socks = endpoint("socks")
        empty = ("", 0)
        if (mode != "manual" or port not in (6268, 7897)
                or http.get_string("host") != LOCAL or http.get_boolean("use-authentication")
                or endpoint("https") != (LOCAL, port) or endpoint("ftp") != empty
                or socks not in (empty, (LOCAL, port))):
            return unsupported("topology")
        bypass = settings.get_strv("ignore-hosts")
        if len(bypass) > 512 or not all(map(valid, bypass)):
            return unsupported("exceptions")
        return dict(v=1, kind="active", adapter="gnome", port=port,
                    socks=socks != empty, bypass=bypass)
    except Exception:
        return unsupported("read")


def send(packet):
    body = json.dumps(packet, separators=(",", ":")).encode()
    if len(body) > 900000:
        body = b'{"v":1,"kind":"unsupported","reason":"exceptions"}'
    try:
        sys.stdout.buffer.write(struct.pack("=I", len(body)) + body)
        sys.stdout.buffer.flush()
    except OSError:
        os._exit(0)


def run(loop=None, input_fd=0):
    from gi.repository import Gio, GLib
    schema = Gio.SettingsSchemaSource.get_default().lookup(SCHEMA, True)
    if not schema:
        raise RuntimeError()
    settings = Gio.Settings.new_full(schema, None, None)
    loop = loop or GLib.MainLoop()
    last = pending = None

    def update():
        nonlocal last, pending
        pending = None
        current = snapshot(settings, children)
        if current != last:
            send(current)
            last = current
        return False

    def changed(*_):
        nonlocal pending
        if pending:
            GLib.source_remove(pending)
        pending = GLib.timeout_add(180, update)

    # Keep the same child objects alive for reads and change notifications.
    children = {key: settings.get_child(key) for key in ("http", "https", "ftp", "socks")}
    for obj in [settings, *children.values()]:
        obj.connect("changed", changed)

    def stop(*_):
        loop.quit()
        return False

    watch = GLib.io_add_watch(input_fd, GLib.PRIORITY_DEFAULT,
                      GLib.IO_IN | GLib.IO_HUP | GLib.IO_ERR | GLib.IO_NVAL, stop)
    update()
    loop.run()
    if GLib.MainContext.default().find_source_by_id(watch):
        GLib.source_remove(watch)


if __name__ == "__main__":
    if sys.argv[1:2] != [ORIGIN]:
        sys.exit(2)
    try:
        run()
    except Exception:
        send(unsupported("read"))
        sys.exit(1)
