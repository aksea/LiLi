# APPseat

**把首页留给常用的 App。**

用 Mac 整理 iPhone 主屏幕。看看哪些 App 常用，把它们放上首页。低频 App 可以移到资源库，仍然安装在手机上。

**[下载 APPseat v2.0.0 预发布版（Mac，约 22 MiB）](https://github.com/aksea/APPseat/releases/download/v2.0.0/APPseat-v2.0.0-macOS-arm64.zip)** · [发布说明与 SHA-256 校验](https://github.com/aksea/APPseat/releases/tag/v2.0.0)

适用于 Apple 芯片 Mac，最低系统要求为 macOS 13。解压 ZIP，把 `APPseat.app` 拖入「应用程序」后打开，无需安装 Python。此版本使用临时签名，未经 Apple 公证。若系统拦截，请先确认下载来源并查看 [Apple 的说明](https://support.apple.com/zh-cn/guide/mac-help/mh40616/mac)。

![APPseat 桌面编辑器和使用频率列表，图中均为模拟数据](docs/preview.png)

## 不接手机，先试一下

[下载源码](https://github.com/aksea/APPseat/archive/refs/heads/main.zip)，解压后用桌面浏览器打开 [ui/index.html](ui/index.html)。演示里的 32 个 App、图标和使用记录都是模拟数据。无需安装依赖，刷新页面即可重置。

试试点「智能整理」→「预览整理效果」。第二页的「清单」和资源库里的「地铁」会出现在首页。点「撤回预览」可以对照原来的位置。

## 在 Mac 上使用

目前支持 4 × 6 的 iPhone 主屏幕。应用使用非公开的 USB 接口，兼容性会受系统版本影响。

1. 用数据线连接一台 iPhone，解锁并信任这台 Mac。打开应用读取桌面。
2. 在「使用频率」中点「导入统计」，手动选择这台 iPhone 在 Mac 上同步的记录文件夹。没有同步记录时，仍可手动整理桌面。
3. 在「智能整理」里预览，或直接拖动图标。点「保留更改」保存本机草稿。⌘Z 可以撤销草稿编辑。
4. 核对变更后点「应用到 iPhone」并确认。应用会再次检查设备、安装清单与布局，写入后从手机读回核对。

**写入前请注意**　应用不提供历史布局恢复。写入后无法用 ⌘Z 还原手机桌面。手动留白、隐藏页和专注模式关联可能变化。断开连接或核对失败时，请先重新读取手机。

## 整理规则

- **首页**　按前台次数选择最常用的 App，默认保留同页相对顺序。想让最常用的 App 排在最前面，可点「仅重排首页现有 App」。
- **其他页**　默认保留至少活跃 10 天的 App 和手动固定项。整理会展开页面文件夹。可以从资源库补入常用 App，手动移出的除外。
- **小组件与入口**　保留 Dock 和网页入口。小组件留在原页，可手动移动。预览只显示名称、图标和占用格数。

## 使用记录与隐私

主屏幕通过 USB 读取。统计来自 Mac 已同步的单台设备 App.InFocus 记录。首次导入时请核对设备文件夹，系统受限时可以按界面提示导入同名副本。

按北京时间统计最多 30 个完整日，剔除首尾两天，至少需要连续 7 天。前台次数包括切回 App 的次数。缺少记录不能说明从未使用。覆盖率的分母是可匹配 App 的前台次数之和，网页和小组件不计入。

按日统计、偏好、文件夹授权、图标、草稿和最近一次布局保存在本机的 `~/Library/Application Support/APPseat/`。旧版用户沿用原有的 `拾屏/` 目录。反馈问题或录屏时建议使用浏览器演示，请勿上传设备文件夹、缓存或个人桌面截图。

## 从源码构建

需要 Xcode 命令行工具、uv 和 Node.js。已构建的 Mac 应用可直接运行，日常使用不需要命令行。

```sh
git clone https://github.com/aksea/APPseat.git
cd APPseat
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt
./build.sh
./test.sh
open build/APPseat.app
```

首次构建后，只改界面可运行 `./build.sh --ui`。单测使用模拟数据，不操作手机。

- `mac/` 为 AppKit 窗口、WebKit 通信和应用图标。
- `ui/` 为布局编辑器、前台记录解析、整理算法和浏览器演示。
- `engine/` 为 USB 通信和写入前后的校验。

## 开源许可与第三方代码

Copyright © 2026 aksea and APPseat contributors.

APPseat 的原创代码采用 [GNU GPL v3.0 或后续版本](LICENSE)（`GPL-3.0-or-later`）。你可以使用、修改和分发。分发修改版时，请保留许可和版权声明，标明改动及日期，按相同许可提供对应源码。项目按原样提供，不附带担保。

[lib/homescreen](lib/homescreen) 选自 [homescreen-mcp](https://github.com/kats1123/homescreen-mcp/tree/1bf46f6304a3b7b04a07a86c63ce86b647b04e2f)，保留其 [MIT 许可](lib/homescreen/LICENSE)。USB 通信使用 [pymobiledevice3 11.77.5](https://pypi.org/project/pymobiledevice3/11.77.5/)（GPL-3.0-or-later）。依赖版本和许可文本见 [requirements.txt](requirements.txt) 与 [licenses.txt](licenses.txt)。[查看 v2.0.0 的依赖源码](docs/sources-v2.0.0.md)。
