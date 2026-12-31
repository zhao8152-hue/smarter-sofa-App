# 开发、测试与部署

[返回项目首页](../README.md) · [Sofa Studio 使用指南](./studio.md)

## 开发环境

项目使用 React 19、TypeScript、Three.js、React Three Fiber、Tailwind CSS 4 和 Vite 6。持续集成使用 Node.js 24。

在仓库目录运行 `npm ci` 安装依赖，再运行 `npm run dev`。用户版入口是 `/`，模型工具入口是 `/studio.html`。也可以用 `npm run studio` 单独启动开发服务器并打开工具。

## 构建

| 命令 | 输出 | 用途 |
| --- | --- | --- |
| `npm run build` | `dist/` | 部署默认用户版，可用 `npm run preview` 本地预览 |
| `npm run build:pages` | `build/pages/` | 同时部署用户版和 `studio/` 下的模型工具 |
| `npm run package` | `release/` | 生成独立的 `SofaApp.html`、手机视图、舒适动效预览和 `SofaStudio.html` |
| `npm run model` | `release/Cognac-Duo.glb` | 导出默认沙发收起姿态的静态分件 |
| `npm run trajectory` | `release/腿托推杆轨迹.html` | 预览默认沙发的推杆轨迹 |

开发服务器上的 Studio 使用 `release/SofaApp.html` 作为导出模板。修改控制端后重新执行 `npm run package` 即可更新模板。自定义型号从 Studio 的型号库导出。

推送到 `main` 时，[GitHub Actions 工作流](../.github/workflows/pages.yml) 依次安装依赖、检查类型、运行测试并发布 GitHub Pages。也可在 [Actions](https://github.com/zhao8152-hue/smarter-sofa-App/actions/workflows/pages.yml) 手动触发。两个演示网址均公开可访问。

## 代码与素材

| 路径 | 内容 |
| --- | --- |
| [src/App.tsx](../src/App.tsx) | 用户版入口、设备切换与偏好设置 |
| [src/components/Studio.tsx](../src/components/Studio.tsx) | 模型编辑工作区 |
| [src/studio](../src/studio/) | 部件绑定、拆面、减面、校准、型号库与导出 |
| [src/lib/rig.ts](../src/lib/rig.ts) | GLB 关节运动与控制点投影 |
| [public/models](../public/models/) | Studio Duo 样板模型与配套配置 |
| [public/effects](../public/effects/) | 通风、加热、按摩和语音动画图集 |

网页按需加载 3D 模块和 WebP 图集，独立 HTML 将资源内嵌。仓库包含渲染好的图集，只有重新生成时才需要安装编码工具。

```sh
npm install --prefix node_modules/.sofa-tools sharp@0.35.6
npm run effects
```

图集生成脚本为 [render-effects.mjs](../scripts/render-effects.mjs) 和 [render-voice.mjs](../scripts/render-voice.mjs)。变更帧数或分区后，同步调整播放逻辑并重新构建。

## 测试

`npm run lint` 进行 TypeScript 类型检查，`npm test` 运行控制逻辑、模型处理和运动校准测试。运行 `npm run model` 后可覆盖导出模型的分组测试。

浏览器测试位于 [tests](../tests/)，通过 Playwright CLI 的 `run-code` 执行。先在项目内创建 `output/playwright/`，按脚本使用的页面准备构建结果。例如，坐垫平滑测试可直接读取本地 Pages 构建文件。

```sh
npm run build:pages
playwright-cli open about:blank
playwright-cli run-code --filename=tests/smooth.playwright.js
playwright-cli close
```

- 用户版交互覆盖灯光、音频、头像、语音、模拟升级和舒适动效。触摸与帧率测试见[移动端性能报告](./performance.md)。
- 模型导入与导出测试使用 `release/Cognac-Duo.glb` 和独立 HTML，需先执行 `npm run model` 与 `npm run package`。
- 拆面测试使用 `npm run test:split-fixture` 生成单网格样板和连续网格测试件。测试文件与导出结果位于 `output/playwright/`。
