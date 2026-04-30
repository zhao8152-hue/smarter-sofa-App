# Smarter Sofa - 智能沙发控制APP

基于 React + Three.js 的智能电动功能沙发控制界面，支持 3D 模型交互、角度调节、音乐播放、氛围灯等功能。

## 技术栈

- **框架**: React 19 + TypeScript
- **3D渲染**: @react-three/fiber + drei + Three.js
- **样式**: Tailwind CSS 4
- **动画**: Motion (Framer Motion)
- **构建**: Vite 6

## 快速开始

```bash
# 安装依赖
npm install

# 启动开发服务器
npm run dev

# 构建生产版本
npm run build

# 预览构建结果
npm run preview
```

## 项目结构

```
smarter-sofa/
├── public/
│   └── models/              # 3D 模型文件目录
│       ├── sofa_recliner.glb
│       └── sofa_recliner.config.json
├── src/
│   ├── components/          # 组件
│   │   ├── SofaVisualizer.tsx  # 3D 场景（含自动节点匹配）
│   │   ├── HomeTab.tsx         # 首页（座椅控制）
│   │   ├── MultimediaTab.tsx   # 多媒体页
│   │   └── SettingsTab.tsx     # 设置页
│   ├── models.ts            # 模型注册表
│   ├── types.ts             # 类型定义
│   ├── App.tsx              # 主应用
│   └── main.tsx             # 入口
├── dist/                    # 构建输出
└── package.json
```

## 替换 3D 模型

1. 将 `.glb` 文件放入 `public/models/` 目录
2. 可选：在同目录创建同名 `.config.json` 配置文件
3. 在 `src/models.ts` 的 `MODELS` 数组中添加一条记录
4. 重新构建：`npm run build`

### 模型配置文件结构

```json
{
  "name": "双人沙发",
  "scale": 3,
  "position": [0, 0.2, 0],
  "camera": {
    "position": [4, 2.5, 6],
    "fov": 40
  },
  "nodes": {
    "backrest_left": "backrest_left",
    "backrest_right": "backrest_right",
    "legrest_left": "legrest_left",
    "legrest_right": "legrest_right",
    "seat_left": "seat_left",
    "seat_right": "seat_right",
    "armrest_left": "armrest_left",
    "armrest_right": "armrest_right",
    "back_panel_left": "back_panel_left",
    "back_panel_right": "back_panel_right"
  },
  "seatConfig": {
    "headAngleRange": [0, 60],
    "legAngleRange": [0, 90]
  }
}
```

说明：
- `scale`：模型缩放值
- `position`：模型在场景中的位置
- `camera`：相机位置和视角
- `nodes`：节点名映射（配置中的 key → GLB 中的实际节点名），留空则使用关键词自动匹配
- `seatConfig`：座椅角度范围

### 节点自动匹配

如果不提供 `nodes` 映射，系统会自动扫描 GLB 中的所有 Mesh 节点，根据关键词（如 backrest、legrest、seat、armrest、左/右等）智能匹配部件角色。

## 部署

构建后的 `dist/` 目录可直接部署到任何静态服务器：

```
dist/
├── index.html
├── assets/
│   ├── index-xxx.js
│   └── index-xxx.css
└── models/
    ├── sofa_recliner.glb
    └── sofa_recliner.config.json
```

部署后替换模型只需替换 `dist/models/` 下的文件，无需重新构建。
