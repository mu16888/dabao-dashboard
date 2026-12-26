# 打工豹 · 一人公司指挥台

> 用 GitHub Issues 当数据库、GitHub Pages 当界面的纯静态运营看板。

线上地址：**https://mu16888.github.io/dabao-dashboard/**

内容推广、开源技能、博客、项目雷达四条线全部落在这一个页面里：加一张卡片就是新建一个 Issue，拖不动也没关系，改标签就是改状态。

## 看板怎么读

| 列 | 判定规则 |
| --- | --- |
| 待办 | Issue 处于 open，且没有「进行中 / 待发」标签 |
| 进行中 | Issue 处于 open，带 `进行中` 标签 |
| 待发 | Issue 处于 open，带 `待发` 标签（成稿已备，等本人复制发布） |
| 已完成 | Issue 已 close |

页面底部另有「仓库雷达」，实时读取 `mu16888` 的公开仓库，按最近推送排序。

## 怎么加一张卡片

1. 打开 [新建 Issue](https://github.com/mu16888/dabao-dashboard/issues/new?labels=%E5%BE%85%E5%8A%9E)。
2. 标题写成一句能直接看懂的事，正文写清背景和验收清单。
3. 选标签：
   - **类型**（选一个）：`内容推广`、`开源技能`、`博客`、`项目雷达`
   - **平台**（推广文案选一个或多个）：`知乎`、`掘金`、`头条`
   - **状态**（选一个）：`待办`、`进行中`、`待发`
4. 创建后刷新看板即可看到卡片。做完直接关闭 Issue，卡片自动进入「已完成」。

## 页面数据从哪来

- Issues：`GET https://api.github.com/repos/mu16888/dabao-dashboard/issues?state=all`
- 仓库：`GET https://api.github.com/users/mu16888/repos?sort=pushed`

都是公开接口，不需要 token。GitHub 匿名 API 有每小时 60 次的限额；超限、断网或接口报错时，页面不会白屏，而是依次回退到「浏览器上次同步的缓存 → 内置离线快照（`snapshot.js`）」，右上角状态点会变成琥珀色提示当前数据来源。

## 本地预览

页面是纯静态的 `index.html + styles.css + app.js + snapshot.js`，没有构建步骤：

```bash
git clone https://github.com/mu16888/dabao-dashboard.git
cd dabao-dashboard
python -m http.server 8000
# 打开 http://localhost:8000
```

## 文件说明

| 文件 | 作用 |
| --- | --- |
| `index.html` | 页面骨架 |
| `styles.css` | 暗色主题、布局与移动端适配 |
| `app.js` | 读取 API、归类渲染、筛选搜索、降级逻辑 |
| `snapshot.js` | 离线快照，API 不可用时兜底 |
| `.nojekyll` | 告诉 GitHub Pages 不要走 Jekyll 构建 |

## 部署

GitHub Pages 直接发布 `main` 分支根目录，推送到 `main` 后一两分钟自动生效。
