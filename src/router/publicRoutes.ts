import type { RouteLocationNormalized } from 'vue-router'

// 未登录时按路径放行。已登录时仍照常加载字典、用户信息和菜单。
const publicPaths = [
  '/kb-public',
  '/login',
  '/social-login',
  '/auth-redirect',
  '/bind',
  '/register',
  '/oauthLogin/gitee',
  '/pms/kb/document/share',
  '/reagent/sample-loan-screen'
]

// 这类分享页使用独立的访问令牌，即使已有后台登录态也跳过后台初始化。
export const publicRouteNames = new Set<string | symbol>(['ReportAjShareLink'])

/** 路由守卫和邮箱绑定共用免登录范围。 */
export const isPublicRoute = ({ name, path }: Pick<RouteLocationNormalized, 'name' | 'path'>) =>
  (name != null && publicRouteNames.has(name)) ||
  publicPaths.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))
