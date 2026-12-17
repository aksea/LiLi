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
        self.icons = {"app.1": "test-png", "webclip.1": "test-clip"}
        self.icon_reads = 0
        self.reads = self.connections = 0
        self.installed = {x["bundle"] for x in frame.items.values() if x["kind"] == "app"} | {e.PREVIEW}
        self.lost_response = False
        self.changed = None
        self.on_write = None

    async def connect(self):
        self.connections += 1

    async def close(self):
        pass

    async def read_icons(self, frame):
        self.icon_reads += 1
        return self.icons.copy()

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
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / "data"
        self.new = fixture()
        self.usb = Simulated(self.new)
        self.flat = flattened(self.new)

    def call(self, action, **extra):
        req = dict(action=action, **extra)
        if action == "apply":
            req.setdefault("base", self.new.base)
        with e.operation_lock(self.root), patch.object(e.asyncio, "sleep", AsyncMock()):
            return asyncio.run(e.dispatch(req, self.usb))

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

    def test_read_fresh_icons_and_apply_returns_none(self):
        first = self.call("read")["snapshot"]
        self.assertEqual(first["icons"], self.usb.icons)
        self.assertEqual(first["layout"]["pages"][0][-1],
                         {"name": "工具", "items": ["app.5", "webclip.1", "app.6"]})
        self.assertNotIn("example.invalid", json.dumps(first))
        self.usb.icons = {"app.2": "changed"}
        second = self.call("read")["snapshot"]
        self.assertEqual(second["icons"], self.usb.icons)
        self.usb.after = e.flat_target(self.new, self.flat)
        result = self.call("apply", base=second["base"], layout=self.flat)
        self.assertEqual(result, {"snapshot": self.usb.after.snapshot({})})
        self.assertEqual(self.usb.icon_reads, 2)
        self.assertEqual({p.name for p in self.root.iterdir()}, {".lock"})
        lock = self.root / ".lock"
        self.assertEqual(lock.stat().st_size, 0)
        self.assertEqual(stat.S_IMODE(lock.stat().st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(self.root.stat().st_mode), 0o700)

    def test_cli_offline_and_lock(self):
        p = subprocess.run([sys.executable, "-B", str(ROOT/"engine.py"), str(self.root)],
                           input='{"action":"offline-probe"}', capture_output=True, text=True, check=True)
        self.assertEqual(json.loads(p.stdout), {"error": "未知的操作。"})
        with e.operation_lock(self.root), self.assertRaisesRegex(e.Stop, "有其他操作"):
            self.call("read")
        self.assertEqual(self.usb.connections, 0)
        self.assertEqual({x.name for x in self.root.iterdir()}, {".lock"})

    def test_reject_legacy_actions_before_connection(self):
        for action in ("load", "backup", "preview", "restore", "seed"):
            with self.subTest(action=action), self.assertRaises(e.Stop):
                self.call(action, id="a" * 32)
        for extra in ({}, {"layout": self.flat}):
            with self.assertRaises(e.Stop):
                self.call("apply", restore="a" * 32, **extra)
        self.assertEqual(self.usb.connections, 0)
        self.assertFalse(self.usb.writes)

    def test_never_access_legacy_data(self):
        self.root.mkdir()
        files = [self.root / name for name in ("current.plist", "icons.json", "backups/fixture.plist")]
        files[-1].parent.mkdir()
        for p in files:
            p.write_bytes(b"private")
        before = {p: p.stat().st_mtime_ns for p in files}

        def guard(function):
            def guarded(path, *args, **kwargs):
                if path != self.root and path.is_relative_to(self.root):
                    raise AssertionError("accessed old data")
                return function(path, *args, **kwargs)
            return guarded

        self.usb.after = e.flat_target(self.new, self.flat)
        with patch.multiple(Path, **{k: guard(getattr(Path, k)) for k in
                                    ("open", "stat", "glob", "mkdir", "chmod", "iterdir")}):
            self.assertEqual(self.call("read")["snapshot"]["icons"], self.usb.icons)
            self.assertEqual(self.call("apply", layout=self.flat)["snapshot"]["icons"], {})
        self.assertEqual(before, {p: p.stat().st_mtime_ns for p in files})
        self.assertTrue(all(p.read_bytes() == b"private" for p in files))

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
            bundles = {i["bundle"] for i in self.new.items.values() if i["kind"] in ("app", "webclip")}
            for n in (1, 2):
                icons = asyncio.run(usb.read_icons(self.new))
                self.assertEqual(icons, {b: base64.b64encode(png).decode() for b in bundles})
                self.assertEqual(board.get_icon_pngdata.await_count, n * len(bundles))
            asyncio.run(usb.close())

    def test_flatten_preserves_aliases_webclips_and_widgets(self):
        self.usb.after = e.flat_target(self.new, self.flat)
        result = self.call("apply", layout=self.flat)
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
        self.assertEqual({p.name for p in self.root.iterdir()}, {".lock"})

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

    def test_invalid_base_or_extra_fields_rejected_offline(self):
        for base in (None, 123, "a" * 63, "z" * 64):
            with self.assertRaises(e.Stop):
                self.call("apply", base=base, layout=self.flat)
        with self.assertRaises(e.Stop):
            self.call("apply", layout=self.flat, device=self.new.device)
        self.assertEqual(self.usb.connections, 0)

    def test_wrong_phone_same_layout_rejected_both_checks(self):
        other = e.Frame(dict(self.new.raw, device="2" * 20))
        self.assertEqual(other.ui, self.new.ui)
        self.assertNotEqual(other.base, self.new.base)
        base = self.call("read")["snapshot"]["base"]
        self.usb = Simulated(other)
        with self.assertRaisesRegex(e.Stop, "设备"):
            self.call("apply", base=base, layout=self.flat)
        self.assertFalse(self.usb.writes)
        self.usb = Simulated(self.new)
        self.usb.changed = other
        with self.assertRaisesRegex(e.Stop, "写入前"):
            self.call("apply", base=base, layout=self.flat)
        self.assertFalse(self.usb.writes)


if __name__ == "__main__":
    unittest.main()
