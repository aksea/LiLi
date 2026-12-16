# 梨梨 LiLi! 使用指南

梨梨由 APPseat 更名而来。[下载 APPseat v1.0.0](https://github.com/aksea/LiLi/releases/download/v1.0.0/APPseat-v1.0.0-macOS-arm64.zip)，解压后将 `APPseat.app` 拖入「应用程序」。

v1.0.0 未经 Apple 公证，首次打开如遇拦截，请参阅 [Apple 的说明](https://support.apple.com/zh-cn/guide/mac-help/mh40616/mac)。

需要运行 macOS 13 或更高版本的 Apple 芯片 Mac，支持 4 × 6 的 iPhone 主屏幕。

## 整理桌面

1. 用 USB 连接一台 iPhone，解锁并信任这台 Mac，然后打开梨梨。
2. 在「使用频率」中点「导入统计」，选择这台 iPhone 同步到 Mac 的记录文件夹。没有记录也可以手动拖动图标。
3. 在「智能整理」中点「预览整理效果」，满意后点「保留更改」存为草稿。可用 ⌘Z 撤销编辑。
4. 核对后点「应用到 iPhone」。写入后无法用 ⌘Z 恢复原布局，隐藏页、留白和专注模式关联可能变化。

## 默认规则

- 首页优先放前台次数最多的 App，尽量保留同页相对顺序。要按次数从高到低排列，点「仅重排首页现有 App」。
- 其他页保留至少活跃 10 天的 App 和手动固定项。手动移入资源库的 App 不会自动补回。
- 记录天数不足时，仍会优化首页，暂不按天数移出 App。记录补足后，下次整理自动恢复筛选。也可以手动调低天数。
- 整理会展开文件夹，保留 Dock 和网页入口。小组件留在原页，可手动移动。移入资源库的 App 仍然安装在手机上。

## 使用统计

统计来自 Mac 同步的 iPhone 前台记录（App.InFocus），每次切回 App 也计一次。按北京时间剔除首尾两天，取最近 7 至 30 个完整日。覆盖率是桌面 App 的前台次数占所有可匹配 App 前台次数的比例。

布局、图标、草稿、偏好和每日统计保存在本机的 `~/Library/Application Support/LiLi!/`，升级时沿用原来的 `拾屏/` 或 `APPseat/` 目录。

## 离线演示

[下载源码](https://github.com/aksea/LiLi/archive/refs/heads/main.zip)，解压后用桌面浏览器打开 `ui/index.html`。演示使用模拟数据，刷新即可重置。
