# 从源码构建

在 Apple 芯片 Mac 上安装 Xcode 命令行工具、uv 和 Node.js。

```sh
git clone https://github.com/aksea/APPseat.git
cd APPseat
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt
./build.sh
./test.sh
open build/APPseat.app
```

首次构建后，只改界面可运行 `./build.sh --ui`。测试使用模拟数据。

## 项目结构

- [mac](../mac) · AppKit 窗口、WebKit 通信和应用图标
- [ui](../ui) · 桌面编辑器、使用统计、布局算法和浏览器演示
- [engine](../engine) · USB 通信与布局校验

## 许可

Copyright © 2026 aksea and APPseat contributors. [GPL-3.0-or-later](../LICENSE)

[lib/homescreen](../lib/homescreen) 选自 [homescreen-mcp](https://github.com/kats1123/homescreen-mcp/tree/1bf46f6304a3b7b04a07a86c63ce86b647b04e2f)，保留其 [MIT 许可](../lib/homescreen/LICENSE)。USB 通信使用 [pymobiledevice3](https://pypi.org/project/pymobiledevice3/11.77.5/)（GPL-3.0-or-later）。

[依赖版本](../requirements.txt) · [第三方许可](../licenses.txt) · [v2.0.0 依赖源码](sources-v2.0.0.md)
