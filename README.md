# OVERDRIVE

> 3D 追尾视角赛博肉鸽武装漂移竞速游戏（TypeScript + Vite + Three.js + Procedural Web Audio API）

- **在线试玩**：https://overdrive-racer.cloud.run

## 核心特色

- **马车式 3D 漂移与空中特技**：起跳锁向漂移（`Space`）、3 阶 Mini-Turbo 轮胎火花加速、3D 跳台飞跃与空中特技、发车弹射起步（Rocket Start）与顺滑贴墙滑行护栏。
- **Blur / 马车式赛道「武装充能棱晶」战斗**：发车 4 秒停火保护，过一号弯后沿赛道生成旋转充能棱晶；拾取激活限时前向武装，3 阶极限漂移与空中特技也可反哺武装时长；对手与 Boss 会争抢充能块并在残血时启动应急能量护盾。
- **7 层分支肉鸽大奖赛**：包含普通赛、精英赛、维修站、黑市商店、随机赛博事件与 1v1 多阶段王牌 Boss 死斗，支持 Heat 0–5 热力难度与局外图鉴解锁。
- **深度车库构筑**：4 台专属技能车架、5 大部件槽位（20 件可升级部件）、4 大流派 24 张超频芯片、6 种赛道异变词缀。
- **三大风格化 3D 场景与纯程序化音频**：樱花浮空峡谷、落日黄金海岸、霓虹雨夜新东京（选择性 HDR 泛光、实时柔阴影、湿滑清漆路面反射、动态飘落花瓣/雨丝与实时合成引擎/音效）。

## 操作按键

| 按键 | 功能 |
| :--- | :--- |
| `W / A / S / D` 或 方向键 | 油门 / 转向 / 刹车 |
| `Space`（配合方向键） | 起跳锁向漂移（松开释放 Mini-Turbo）/ 空中特技 |
| `Shift` | 氮气加速（Nitro） |
| `E` | 释放车架专属主动技能 |
| `R` | 一键赛道回正 |
| `ESC` | 暂停 / 查看当前构筑 |

## 本地运行

需要 Node.js 22+（或 Bun）：

```bash
# 安装依赖
npm install

# 本地开发预览（http://127.0.0.1:5173）
npm run dev

# 构建生产单文件产物并启动服务（http://localhost:8080）
npm run build
npm start
```

## 项目结构

```text
.
├── index.html            # 页面入口
├── server.js             # 零依赖 Node.js 静态托管服务
├── vite.config.ts        # Vite + vite-plugin-singlefile 打包配置
└── src/
    ├── main.ts           # 游戏主循环、存档与场景状态机
    ├── types.ts          # 核心类型定义
    ├── styles.css        # 现代街机 HUD 与界面样式
    ├── data/content.ts   # 车架、部件、武器、芯片、Boss 与事件数据
    ├── game/
    │   ├── raceEngine.ts # 3D 物理、漂移、充能武装、AI 与 Boss 引擎
    │   ├── renderer.ts   # Three.js 场景渲染与 2D 战术叠加层
    │   ├── biomes.ts     # 三大生物群落天空盒、光照与程序化纹理
    │   ├── track.ts      # 3D 坡度/倾角赛道、跳台、金币与充能棱晶生成
    │   ├── tour.ts       # 7 层肉鸽巡回赛分支路线图生成
    │   └── audio.ts      # Web Audio API 实时合成引擎与战斗音效
    └── ui/screens.ts     # 车库、路线图、黑市商店、HUD 与结算界面
```
