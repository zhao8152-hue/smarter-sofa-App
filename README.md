# Smarter Sofa

Smarter Sofa 是一个智能沙发交互原型，包含面向手机和平板的控制界面，以及用于适配不同沙发型号的 3D 编辑器。

**[体验沙发控制](https://zhao8152-hue.github.io/smarter-sofa-App/)**　·　**[打开 Sofa Studio](https://zhao8152-hue.github.io/smarter-sofa-App/studio/)**

<p>
  <a href="https://zhao8152-hue.github.io/smarter-sofa-App/"><img src="./docs/images/user.png" width="26%" alt="手机上的双座沙发控制界面"></a>
  <a href="https://zhao8152-hue.github.io/smarter-sofa-App/studio/"><img src="./docs/images/studio.png" width="70%" alt="Sofa Studio 中的腿托运动校准界面"></a>
</p>

**沙发控制**　切换到 3D 视图，拖动白点调节靠背和腿托。左右座可以独立调节或同步联动，支持坐姿记忆、通风、加热、按摩和影音灯光场景。

**Sofa Studio**　导入 GLB 模型，拆分并绑定部件，校准转轴和推杆，预览坐垫与腿托的联动。可为 1–4 座沙发配置功能，导出可离线打开的 HTML。

演示在浏览器中运行。设备连接、座椅控制、语音识别和固件升级均为模拟，无需连接硬件。

## 本地运行

项目使用 React、TypeScript、Three.js 和 Vite。建议使用 Node.js 24。

```sh
npm ci
npm run dev
```

默认地址为 [沙发控制](http://localhost:3000/) 和 [Sofa Studio](http://localhost:3000/studio.html)。

## 文档

- [控制界面与真机接入](./docs/interaction.md)
- [Sofa Studio 使用指南](./docs/studio.md)
- [开发、测试与部署](./docs/development.md)
- [移动端性能与手势验证](./docs/performance.md)
