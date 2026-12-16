# SPDX-License-Identifier: GPL-3.0-or-later
"""APPseat · single-request local layout engine. Only USB.write performs a device write."""
from __future__ import annotations

import asyncio
import base64
from collections import Counter
from contextlib import contextmanager, redirect_stdout, suppress
from datetime import datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import sys
import tempfile

from homescreen.device import library_from_installed, to_root_archive
from homescreen.model import Layout, Grid, is_widget, widget_apps

PREVIEW = "com.apple.PreviewShell"


class Stop(Exception):
    pass


def require(ok, msg):
    if not ok:
        raise Stop(msg)


def sha(b):
    return hashlib.sha256(b).hexdigest()


def plist(obj):
    return plistlib.dumps(obj, fmt=plistlib.FMT_BINARY, sort_keys=True)


def now():
    return datetime.now().astimezone().isoformat(timespec="seconds")


def display(x):
    return x.get("displayIdentifier") or x.get("bundleIdentifier")


def alias(x):
    return x.get("iconType") == "app" and x.get("bundleIdentifier") != display(x)


def widget_key(x):
    # Preserve single-widget configuration, stack order, and individual stack element IDs.
    keys = ("gridSize", "widgetIdentifier", "containerBundleIdentifier", "bundleIdentifier",
            "elementType", "allowsSuggestions", "allowsExternalSuggestions")
    return ([x.get(k) for k in keys], x.get("userSelectedElementIdentifier") or x.get("uniqueIdentifier"),
            [widget_key(v) for v in x.get("elements", [])])


def require_grid(metrics):
    require(isinstance(metrics, dict) and metrics.get("homeScreenIconColumns") == 4
            and metrics.get("homeScreenIconRows") == 6 and Grid.from_metrics(metrics) == Grid(),
            "此 iPhone 的桌面网格不受支持，当前版本只支持 4 × 6。")


class Frame:
    def __init__(self, raw):
        self.raw = raw
        self.device = raw["device"]
        require_grid(raw["metrics"])
        require(raw["product"].startswith("iPhone") and re.fullmatch("[a-f0-9]{20}", self.device),
                "设备信息不正确。")
        self.lay = Layout(raw["state"], library=raw["library"])
        self.refs = {}
        self.items = {}
        names = {n.bundle_id: n.name for n in self.lay.nodes.values()
                 if n.kind == "app" and n.name != n.bundle_id}

        def pack(n):
            if n.kind == "folder":
                require(all(c.kind in ("app", "webclip") for p in n.children for c in p),
                        "无法处理包含特殊项目的文件夹。")
                return dict(name=n.name, items=[pack(c) for p in n.children for c in p])
            x = n.raw
            if n.kind == "app":
                bundle = n.bundle_id
                name = names.get(bundle, n.name)
                require(bundle == display(x) or alias(x), "无法确认 App 图标标识。")
                key = "alias:" + display(x) if alias(x) else bundle
            elif n.kind == "webclip":
                key = bundle = display(x)
                name = n.name
            elif n.kind == "widget":
                ids = widget_apps(x)
                bundle = ids[0] if ids else ""
                labels = dict.fromkeys(names[b] for b in ids if b in names)
                name = x.get("displayName") or "、".join(labels) or ("叠放小组件" if len(ids) > 1 else "小组件")
                key = "widget:" + (display(x) or x.get("uniqueIdentifier") or sha(plist(x)))
                require(str(x.get("gridSize", "")).lower() in ("small", "medium", "large"),
                        "出现不支持的小组件尺寸。")
            else:
                raise Stop("发现未知桌面项目，已停止以保留原布局。")
            require(key and key not in self.refs, "桌面项目标识重复或缺失，请重新读取。")
            self.refs[key] = x
            w, h = self.lay.dims(n)
            self.items[key] = dict(name=name, kind=n.kind, bundle=bundle, w=w, h=h)
            return key

        self.ui = dict(dock=[pack(n) for n in self.lay.dock],
                       pages=[[pack(n) for n in p] for p in self.lay.pages],
                       library=[pack(n) for n in self.lay.library])
        require(all(isinstance(i, str) for i in self.ui["dock"] + self.ui["library"]),
                "目前不支持 Dock 或资源库中含文件夹的布局。")
        self.base = sha(json.dumps(self.signature(), sort_keys=True).encode())

    def signature(self, postwrite=False):
        def sig(n):
            x = n.raw
            if n.kind == "folder":
                return ("folder", n.name, [[sig(c) for c in p] for p in n.children])
            if n.kind == "widget":
                return ("widget", widget_key(x), None if postwrite else display(x))
            if n.kind == "webclip":
                return ("webclip", display(x), n.name, x.get("webClipURL"))
            return ("app", n.bundle_id, alias(x), None if postwrite else display(x))
        return ([self.raw[k] for k in ("device", "product", "os", "installed_sha256")],
                [[sig(n) for n in p] for p in [self.lay.dock, *self.lay.pages]],
                sorted(sig(n) for n in self.lay.library))

    def snapshot(self, icons):
        return dict(base=self.base, device=self.device, product=self.raw["product"], os=self.raw["os"],
                    created=self.raw["created"], layout=self.ui, items=self.items,
                    icons={b: icons[b] for b in {x["bundle"] for x in self.items.values()} if b in icons})

def write_file(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        f = Path(tmp.name)
        try:
            os.fchmod(tmp.fileno(), 0o600)
            tmp.write(data)
            tmp.flush()
            os.fsync(tmp.fileno())
            require(f.read_bytes() == data, "保存校验未通过，请检查可用空间。")
            os.replace(f, path)
        finally:
            f.unlink(missing_ok=True)


def read_frame(path):
    require(not path.is_symlink() and path.is_file(), "找不到本机桌面缓存。")
    try:
        raw = plistlib.loads(path.read_bytes())
        require(sha(plist(raw["content"])) == raw["sha256"], "本机布局校验未通过，已停止。")
        return Frame(raw["content"])
    except (ValueError, TypeError, KeyError, plistlib.InvalidFileException):
        raise Stop("桌面缓存损坏，请重新读取手机。") from None


def save_frame(path, raw):
    checksum = sha(plist(raw))
    write_file(path, plist(dict(content=raw, sha256=checksum)))
    saved = read_frame(path)
    require(saved.raw == raw, "布局保存后校验失败。")
    return saved


class Store:
    def __init__(self, root):
        self.root = Path(root)
        require(not self.root.is_symlink(), "数据目录不能是符号链接。")
        self.root.mkdir(exist_ok=True, parents=True, mode=0o700)
        self.root.chmod(0o700)
        self.cache = self.root / "current.plist"
        self.icons = self.root / "icons.json"

    @contextmanager
    def lock(self):
        fd = os.open(self.root / ".lock", os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW, mode=0o600)
        with os.fdopen(fd, "a") as f:
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                raise Stop("有其他操作正在进行，请稍后再试。") from None
            yield

    def get_icons(self):
        if self.icons.exists():
            require(not self.icons.is_symlink(), "图标缓存位置不正确。")
            self.icons.chmod(0o600)
            return json.loads(self.icons.read_bytes())
        return {}

    def load(self):
        snap = read_frame(self.cache).snapshot(self.get_icons()) if self.cache.exists() else None
        return dict(snapshot=snap)


class USB:
    async def connect(self):
        from pymobiledevice3 import usbmux
        from pymobiledevice3.lockdown import create_using_usbmux
        usb = [d for d in await usbmux.list_devices() if d.connection_type == "USB"]
        require(len(usb) == 1, "请用数据线只连接一台 iPhone，解锁并信任此 Mac。")
        serial = usb[0].serial
        self.ld = await create_using_usbmux(serial=serial, connection_type="USB", pair_timeout=15)
        info = self.ld.all_values
        require(info.get("UniqueDeviceID") == serial and info.get("ProductType", "").startswith("iPhone"),
                "请选择通过 USB 连接的 iPhone。")
        self.device = sha(serial.encode())[:20]
        async with self.board() as board:
            self.metrics = await board.get_homescreen_icon_metrics()
        require_grid(self.metrics)

    def board(self):
        from pymobiledevice3.services.springboard import SpringBoardServicesService
        return SpringBoardServicesService(lockdown=self.ld)

    async def read(self):
        from pymobiledevice3.services.installation_proxy import InstallationProxyService
        async with self.board() as board:
            state = await board.get_icon_state(format_version="2")
        require(isinstance(state, list) and len(state) > 1, "未能识别手机桌面。")
        async with InstallationProxyService(lockdown=self.ld) as ip:
            inventory = await ip.get_apps(application_type="Any", calculate_sizes=False, show_placeholders=True)
        require(inventory, "未能读取已安装 App。")
        self.installed = set(inventory)
        info = self.ld.all_values
        return Frame(dict(state=state, library=library_from_installed(state, inventory),
                          metrics=self.metrics, device=self.device, product=info["ProductType"],
                          os=info["ProductVersion"], created=now(),
                          installed_sha256=sha(json.dumps(sorted(inventory)).encode())))

    async def cache_icons(self, store, frame):
        icons = store.get_icons()
        missing = sorted({x["bundle"] for x in frame.items.values() if x["kind"] in ("app","webclip")} - icons.keys())
        if not missing:
            return
        async with self.board() as board:
            for b in missing:
                try:
                    png = await asyncio.wait_for(board.get_icon_pngdata(b), timeout=2)
                except (TimeoutError, ConnectionError):
                    break
                except Exception:
                    continue
                if png and png.startswith(b"\x89PNG\r\n\x1a\n"):
                    icons[b] = base64.b64encode(png).decode("ascii")
        write_file(store.icons, json.dumps(icons, separators=(",", ":")).encode())

    async def write(self, doc):
        async with self.board() as board:
            await board.set_icon_state(doc)

    async def close(self):
        if hasattr(self, "ld"):
            await self.ld.close()



def flat_target(live, layout):
    require(isinstance(layout, dict) and set(layout) == {"dock", "pages", "library"},
            "桌面草稿格式不正确。")
    dock, pages, library = (layout[k] for k in ("dock", "pages", "library"))
    require(isinstance(pages, list) and all(isinstance(row, list) for row in [dock, *pages, library]),
            "每个桌面区域必须是列表。")
    ids = [item for row in [dock, *pages, library] for item in row]
    require(all(isinstance(i, str) for i in ids), "草稿只支持平铺，请先展开所有文件夹。")
    require(len(ids) == len(set(ids)) and set(ids) == set(live.refs),
            "草稿中有缺失、重复或未知图标，未写入。")
    def row(keys):
        return [live.refs[i] for i in keys]
    return Frame(dict(live.raw, state=[row(dock), *map(row, pages)], library=row(library)))


def validate(live, target, installed):
    for key, reason in (("device", "设备"), ("os", "系统版本"), ("product", "机型"),
                        ("installed_sha256", "安装清单")):
        require(live.raw[key] == target.raw[key], f"{reason}与草稿不一致，已停止。")
    lay = target.lay
    metrics = live.raw["metrics"]
    require(0 < len(lay.pages) <= metrics.get("homeScreenIconMaxPages", 15),
            "请至少保留一页，并且不要超出手机允许的页数。")
    require(len(lay.dock) <= lay.grid.dock and all(n.kind in ("app", "webclip") for n in lay.dock),
            "Dock 最多可放四个图标，不能放入小组件或文件夹。")
    require(all(n.kind == "app" and not alias(n.raw) for n in lay.library),
            "网页快捷方式、小组件和重复图标不能移入资源库。")
    require(all(p and sum(n.slots for n in p) <= lay.grid.slots and not lay.place(p)[1]
                for p in lay.pages), "页面有空页或图标无法放入，请调整布局。")
    require(all(n.kind != "folder" for n in lay.nodes.values()), "草稿只支持平铺，请先展开所有文件夹。")
    require(not lay.validate(), "目标布局未通过页面校验。")

    def inventory(frame):
        apps, clips, widgets = set(), {}, Counter()
        for key, item in frame.items.items():
            x = frame.refs[key]
            if item["kind"] == "app":
                apps.add(item["bundle"])
            if item["kind"] == "webclip":
                clips[key] = (item["name"], x.get("webClipURL"))
            if item["kind"] == "widget":
                widgets[plist(widget_key(x))] += 1
        return apps, clips, widgets

    current = inventory(live)
    wanted = inventory(target)
    require(current == wanted, "App、网页快捷方式或小组件已变化，未写入手机。")
    require(wanted[0] <= installed, "部分 App 已不在安装清单中，未写入手机。")
    require(all(x.get("bundleIdentifier") in target.refs for x in target.refs.values() if alias(x)),
            "重复图标缺少主图标。")


def archive(target, installed):
    """SpringBoard's dictionary import. Keep duplicate-icon dictionaries and widget element IDs."""
    state = target.raw["state"]
    doc = to_root_archive(state, target.raw["library"])

    for source, converted in zip(state, [doc["buttonBar"], *doc["iconLists"]], strict=True):
        require(len(source) == len(converted), "图标转换数量异常。")
        for i, (x, item) in enumerate(zip(source, converted)):
            if is_widget(x):
                require(widget_key(item) == widget_key(x), "小组件配置发生变化。")
            elif alias(x):
                # An alias's displayIdentifier alone is not the installed application's ID.
                converted[i] = {k: v for k, v in x.items() if k != "iconLists"}
            else:
                require(item == display(x), "图标标识转换失败。")

    require(sorted(doc["ignored"]) == sorted(target.ui["library"]), "资源库清单校验失败。")
    if PREVIEW in installed and PREVIEW not in target.refs:
        doc["ignored"].append(PREVIEW)
    require(plistlib.loads(plist(doc)) == doc, "手机布局序列化校验失败。")
    return doc


async def apply(store, req, usb, live):
    target = flat_target(live, req["layout"])
    validate(live, target, usb.installed)
    doc = archive(target, usb.installed)
    if live.base == target.base:
        return live
    check = await asyncio.wait_for(usb.read(), 35)
    require(check.base == live.base == req["base"], "写入前桌面或应用发生变化，未写入。")
    # A disconnected reply can still mean success. Never send a second write.
    try:
        await asyncio.wait_for(usb.write(doc), 25)
    except Exception:
        pass
    await asyncio.sleep(2)
    try:
        actual = await asyncio.wait_for(usb.read(), 35)
    except Exception:
        raise Stop("已尝试写入，但未能回读。请重新连接并读取手机，勿重复写入。") from None
    if actual.signature(postwrite=True) != target.signature(postwrite=True):
        if actual.device == live.device:
            with suppress(Exception):
                save_frame(store.cache, actual.raw)
        raise Stop("回读与方案不一致，请重新读取手机并核对，未自动重试。")
    return actual


async def dispatch(store, req, phone=None):
    action = req.get("action")
    if action == "load":
        return store.load()
    require(action in ("read", "apply"), "未知的操作。")
    if action == "apply":
        require(set(req) == {"action", "base", "layout"}, "写入请求格式不正确，请重新生成桌面草稿。")
        require(store.cache.exists(), "请先读取当前手机桌面。")
        cached = read_frame(store.cache)
        require(cached.base == req.get("base"), "桌面预览已经过期，请重新读取手机。")
    usb = phone if phone is not None else USB()
    try:
        await asyncio.wait_for(usb.connect(), 25)
        live = await asyncio.wait_for(usb.read(), 35)
        if action == "read":
            await asyncio.wait_for(usb.cache_icons(store, live), 80)
        else:
            require(live.device == cached.device, "连接的 iPhone 与预览不符。")
            require(live.base == cached.base, "手机布局、系统版本或安装清单已变化，请重新读取。")
            live = await apply(store, req, usb, live)
        try:
            save_frame(store.cache, live.raw)
            return store.load()
        except Exception:
            if action == "apply":
                raise Stop("手机布局已核对，但本地缓存更新失败。请检查磁盘空间，重新读取手机。") from None
            raise
    finally:
        with suppress(Exception):
            await asyncio.wait_for(usb.close(), 3)


def main():
    os.umask(0o077)
    try:
        with redirect_stdout(sys.stderr):
            req = json.load(sys.stdin)
            require(isinstance(req, dict), "请求格式不正确。")
            store = Store(sys.argv[1])
            with store.lock():
                resp = asyncio.run(dispatch(store, req))
    except Stop as exc:
        resp = {"error": str(exc)}
    except TimeoutError:
        resp = {"error": "读取超时，请解锁手机并检查 USB 连接。"}
    except PermissionError:
        resp = {"error": "无法访问本地文件，请检查 APPseat 的数据目录权限。"}
    except Exception:
        resp = {"error": "读取失败，请检查本地文件和 USB 连接，解锁 iPhone 并信任此 Mac。"}
    print(json.dumps(resp, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    main()
