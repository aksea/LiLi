# SPDX-License-Identifier: GPL-3.0-or-later
"""Synthetic layouts and simulated phone services only."""
import asyncio
import base64
import copy
import json
from pathlib import Path
import plistlib
import stat
import subprocess
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
import unittest

import engine as e

ROOT = Path(__file__).resolve().parent


def fixture():
    def app(i):
        key = f"app.{i}"
        return dict(bundleIdentifier=key, displayIdentifier=key, displayName=f"应用 {i}", iconType="app")

    clip = dict(iconType="webClip", displayIdentifier="webclip.1", displayName="网页",
                webClipURL="https://example.invalid/")
    folder = dict(listType="folder", displayName="工具", iconLists=[[app(5), clip], [app(6)]])
    alias = dict(app(1), displayIdentifier="duplicate.1", iconLists=[])
    widget = dict(displayIdentifier="single", gridSize="small", widgetIdentifier="today",
                  containerBundleIdentifier="app.2", userSelectedElementIdentifier="config.1")
    stack = dict(displayIdentifier="stack", gridSize="medium", elements=[
        dict(containerBundleIdentifier=f"app.{i}", uniqueIdentifier=f"config.{i}") for i in [3, 4]])
    state = [[app(i) for i in range(1, 5)], [widget, stack, alias, folder],
             [app(i) for i in range(7, 23)]]
    installed = [f"app.{i}" for i in range(1, 24)] + [e.PREVIEW]
    return e.Frame(dict(state=state, library=[app(23)], device="1" * 20, os="26", product="iPhone17,1",
                        metrics=dict(homeScreenIconColumns=4, homeScreenIconRows=6, homeScreenIconMaxPages=15),
                        created=e.now(), installed_sha256=e.sha(json.dumps(sorted(installed)).encode())))


def flattened(source):
    out = dict(dock=source.ui["dock"].copy(), pages=[], library=source.ui["library"].copy())
    live = [key for key in source.items if key not in out["dock"] + out["library"]]
    # Preserve the widgets on the same pages while expanding folder contents to new pages.
    for page in source.ui["pages"]:
        row = [x for x in page if isinstance(x, str)]
        out["pages"].append(row)
        for x in row:
            live.remove(x)
    out["pages"].extend(live[k:k+24] for k in range(0, len(live), 24))
    return out


class Simulated:
    def __init__(self, frame):
        self.current = self.after = frame
        self.writes = []
        self.reads = self.connections = 0
        self.installed = {x["bundle"] for x in frame.items.values() if x["kind"] == "app"} | {e.PREVIEW}
        self.lost_response = False
        self.changed = None
        self.on_write = None

    async def connect(self):
        self.connections += 1

    async def close(self):
        pass

    async def cache_icons(self, store, frame):
        pass

    async def read(self):
        self.reads += 1
        if self.reads == 2 and self.changed:
            return self.changed
        return self.current

    async def write(self, document):
        self.writes.append(document)
        if self.on_write:
            self.on_write()
        self.current = self.after
        if self.lost_response:
            raise ConnectionError("No response")


class TestEngine(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory(dir=ROOT)
        self.addCleanup(tmp.cleanup)
        self.store = e.Store(Path(tmp.name) / "data")
        self.new = fixture()
        e.save_frame(self.store.cache, self.new.raw)
        self.usb = Simulated(self.new)
        self.flat = flattened(self.new)

    def call(self, action, **extra):
        req = dict(action=action, **extra)
        req.setdefault("base", self.new.base)
        with patch.object(e.asyncio, "sleep", AsyncMock()):
            return asyncio.run(e.dispatch(self.store, req, self.usb))

    def test_widget_labels_follow_device(self):
        raw = copy.deepcopy(self.new.raw)
        widget = raw["state"][1][0]
        widget["containerBundleIdentifier"] = "app.23"
        raw["library"][0]["displayName"] = "自定义名称"
        items = e.Frame(raw).items
        self.assertEqual(items["widget:single"]["name"], "自定义名称")
        self.assertEqual(items["widget:stack"]["name"], "应用 3、应用 4")
        widget["containerBundleIdentifier"] = "unlisted.widget"
        self.assertEqual(e.Frame(raw).items["widget:single"]["name"], "小组件")
        widget["displayName"] = "组件标题"
        self.assertEqual(e.Frame(raw).items["widget:single"]["name"], "组件标题")

    def test_offline_load_and_cli(self):
        self.assertEqual(self.call("load"), {"snapshot": self.new.snapshot({})})
        folder = self.new.ui["pages"][0][-1]
        self.assertEqual(folder, {"name": "工具", "items": ["app.5", "webclip.1", "app.6"]})
        self.assertNotIn("example.invalid", json.dumps(self.call("load")))
        self.store.cache.unlink()
        p = subprocess.run([sys.executable, "-B", str(ROOT/"engine.py"), str(self.store.root)],
                           input='{"action":"load"}', capture_output=True, text=True, check=True)
        self.assertEqual(json.loads(p.stdout), {"snapshot": None})
        with self.assertRaises(e.Stop):
            self.call("apply", layout=self.flat)
        self.assertEqual(self.usb.connections, 0)
        self.assertEqual({x.name for x in self.store.root.iterdir()}, {".lock"})

    def test_reject_legacy_actions_before_connection(self):
        for action in ("backup", "preview", "restore", "seed"):
            with self.subTest(action=action), self.assertRaises(e.Stop):
                self.call(action, id="a" * 32)
        for extra in ({}, {"layout": self.flat}):
            with self.assertRaises(e.Stop):
                self.call("apply", restore="a" * 32, **extra)
        self.assertEqual(self.usb.connections, 0)
        self.assertFalse(self.usb.writes)

    def test_history_untouched(self):
        history = self.store.root / "backups"
        history.mkdir(mode=0o750)
        old = history / ("a" * 32 + ".plist")
        old.write_bytes(b"unchanged")
        previous = history.stat().st_mode, history.stat().st_mtime_ns, old.stat().st_mtime_ns

        def guard(function):
            def guarded(path, *args, **kwargs):
                if path.is_relative_to(history):
                    raise AssertionError("accessed history")
                return function(path, *args, **kwargs)
            return guarded

        self.usb.after = e.flat_target(self.new, self.flat)
        with patch.multiple(Path, **{k: guard(getattr(Path, k)) for k in
                                    ("open", "stat", "glob", "mkdir", "chmod", "iterdir")}):
            self.store = e.Store(self.store.root)
            for result in (self.call("load"), self.call("read"), self.call("apply", layout=self.flat)):
                self.assertEqual(set(result), {"snapshot"})
        self.assertEqual(list(history.iterdir()), [old])
        self.assertEqual(previous, (history.stat().st_mode, history.stat().st_mtime_ns, old.stat().st_mtime_ns))
        self.assertEqual(old.read_bytes(), b"unchanged")

    def test_cached_icons_and_privacy(self):
        self.store.icons.write_text(json.dumps({"app.1": "xx", "missing": "yy"}))
        snap = self.call("read")["snapshot"]
        self.assertEqual(snap["icons"], {"app.1": "xx"})
        self.assertEqual(self.usb.writes, [])
        for p in [self.store.root, *self.store.root.rglob("*")]:
            self.assertEqual(stat.S_IMODE(p.stat().st_mode), 0o700 if p.is_dir() else 0o600)

    def test_usb_filters_and_icons(self):
        usb = e.USB()
        phone = SimpleNamespace(connection_type="USB", serial="phone")
        wifi = SimpleNamespace(connection_type="Network", serial="other")
        mux = SimpleNamespace(list_devices=AsyncMock())
        info = dict(UniqueDeviceID="phone", ProductType="iPhone17,1", ProductVersion="26")
        ld = SimpleNamespace(all_values=info, close=AsyncMock())
        create = AsyncMock(return_value=ld)
        png = b"\x89PNG\r\n\x1a\n..."
        board = AsyncMock()
        board.get_homescreen_icon_metrics.return_value = self.new.raw["metrics"]
        board.get_icon_pngdata.return_value = png
        usb.board = MagicMock()
        usb.board.return_value.__aenter__.return_value = board
        modules = {"pymobiledevice3": SimpleNamespace(usbmux=mux),
                   "pymobiledevice3.lockdown": SimpleNamespace(create_using_usbmux=create)}
        with patch.dict(sys.modules, modules):
            for devices in ([], [wifi], [phone, phone, wifi]):
                mux.list_devices.return_value = devices
                with self.assertRaises(e.Stop):
                    asyncio.run(usb.connect())
            create.assert_not_awaited()
            mux.list_devices.return_value = [phone, wifi]
            info["ProductType"] = "iPad14,1"
            with self.assertRaises(e.Stop):
                asyncio.run(usb.connect())
            info["ProductType"] = "iPhone17,1"
            asyncio.run(usb.connect())
            self.assertEqual(create.await_args.kwargs["connection_type"], "USB")
            self.assertEqual(usb.device, e.sha(phone.serial.encode())[:20])
            cached = {i["bundle"]: "cached" for i in self.new.items.values() if i["kind"] in ("app","webclip")}
            missing = next(iter(cached))
            del cached[missing]
            self.store.icons.write_text(json.dumps(cached))
            asyncio.run(usb.cache_icons(self.store, self.new))
            asyncio.run(usb.cache_icons(self.store, self.new))
            board.get_icon_pngdata.assert_awaited_once_with(missing)
            self.assertEqual(self.store.get_icons(), {**cached, missing: base64.b64encode(png).decode()})
            asyncio.run(usb.close())

    def test_flatten_preserves_aliases_webclips_and_widgets(self):
        self.usb.after = e.flat_target(self.new, self.flat)
        before = []
        self.usb.on_write = lambda: before.append({p.name for p in self.store.root.iterdir()})
        with patch.object(e, "write_file", wraps=e.write_file) as write:
            result = self.call("apply", layout=self.flat)
            write.assert_called_once()
            self.assertEqual(write.call_args.args[0], self.store.cache)
        self.assertEqual(before, [{"current.plist"}])
        self.assertEqual({p.name for p in self.store.root.iterdir()}, {"current.plist"})
        self.assertEqual(result, self.store.load())
        self.assertEqual(result, {"snapshot": self.usb.after.snapshot({})})
        self.assertEqual(len(self.usb.writes), 1)
        doc = self.usb.writes[0]
        self.assertEqual(doc, plistlib.loads(e.plist(doc)))
        self.assertEqual(doc["ignored"], ["app.23", e.PREVIEW])
        icons = [item for page in doc["iconLists"] for item in page]
        self.assertIn("webclip.1", icons)
        alias = next(x for x in icons if isinstance(x, dict) and e.alias(x))
        self.assertNotIn("iconLists", alias)
        self.assertEqual((alias["displayIdentifier"], alias["bundleIdentifier"]), ("duplicate.1", "app.1"))
        self.assertEqual(icons[0]["uniqueIdentifier"], "config.1")
        self.assertEqual(icons[1]["elements"], self.new.refs["widget:stack"]["elements"])

    def test_lost_response_never_resends(self):
        self.usb.after = e.flat_target(self.new, self.flat)
        self.usb.lost_response = True
        result = self.call("apply", layout=self.flat)
        self.assertEqual(result["snapshot"]["layout"], self.flat)
        self.assertEqual(len(self.usb.writes), 1)
        self.assertEqual(self.usb.reads, 3)

    def test_no_write_on_bad_targets(self):
        def invalid(fn):
            layout = copy.deepcopy(self.flat)
            fn(layout)
            with self.assertRaises(e.Stop):
                self.call("apply", layout=layout)
        invalid(lambda x: x["pages"].append([]))
        invalid(lambda x: x["library"].pop())
        invalid(lambda x: x["library"].append(x["dock"][0]))
        invalid(lambda x: x["library"].append(x["pages"][0].pop(0)))
        invalid(lambda x: x["library"].append(x["pages"][0].pop(2)))
        invalid(lambda x: x["dock"].append(x["pages"][1].pop()))
        invalid(lambda x: x["pages"][0].extend(x["pages"].pop(1)))
        invalid(lambda x: x["library"].append(x["pages"][2].pop(1)))
        with self.assertRaises(e.Stop):
            self.call("apply", layout=self.new.ui)
        with self.assertRaises(e.Stop):
            self.call("apply", layout=self.flat, base="stale")
        self.usb.installed.remove("app.1")
        with self.assertRaisesRegex(e.Stop, "安装清单"):
            self.call("apply", layout=self.flat)
        self.assertFalse(self.usb.writes)

    def test_changed_phone_or_layout(self):
        for key, value in (("device", "a" * 20), ("os", "other"), ("installed_sha256", "other")):
            self.usb.current = e.Frame(dict(self.new.raw, **{key: value}))
            with self.assertRaises(e.Stop):
                self.call("apply", layout=self.flat)
        self.assertFalse(self.usb.writes)
        self.usb = Simulated(self.new)
        self.usb.changed = e.flat_target(self.new, self.flat)
        with self.assertRaisesRegex(e.Stop, "写入前"):
            self.call("apply", layout=self.flat)
        self.assertEqual(self.usb.reads, 2)
        self.assertFalse(self.usb.writes)

    def test_postwrite_mismatch(self):
        raw = copy.deepcopy(e.flat_target(self.new, self.flat).raw)
        raw["state"][1][0]["userSelectedElementIdentifier"] = "changed"
        self.usb.after = e.Frame(raw)
        with self.assertRaisesRegex(e.Stop, "回读"):
            self.call("apply", layout=self.flat)
        self.assertEqual(len(self.usb.writes), 1)
        self.assertEqual(self.store.load()["snapshot"]["base"], self.usb.after.base)

    def test_noop_and_readback_failure(self):
        self.usb.current = e.flat_target(self.new, self.flat)
        base = self.call("read")["snapshot"]["base"]
        self.call("apply", layout=self.flat, base=base)
        self.assertFalse(self.usb.writes)
        self.flat["dock"].reverse()
        self.usb.on_write = lambda: setattr(self.usb, "read", AsyncMock(side_effect=ConnectionError()))
        with self.assertRaisesRegex(e.Stop, "未能回读"):
            self.call("apply", layout=self.flat, base=base)
        self.assertEqual(len(self.usb.writes), 1)

    def test_corrupted_cache(self):
        data = plistlib.loads(self.store.cache.read_bytes())
        data["content"]["state"].pop()
        self.store.cache.write_bytes(e.plist(data))
        with self.assertRaisesRegex(e.Stop, "校验"):
            self.call("apply", layout=self.flat)
        self.assertEqual(self.usb.connections, 0)


if __name__ == "__main__":
    unittest.main()
