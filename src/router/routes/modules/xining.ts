import type { RouteParams } from 'vue-router'
import { Layout } from '@/utils/router-helper'

const kbSpaceTabKey = ({ spaceId }: RouteParams) => `/kb/space/${spaceId}`

const remainingRouter: AppRouteRecordRaw[] = [
  {
    path: '/amf',
    component: Layout,
    name: 'AmfRouter',
    meta: {
      hidden: true
    }
  },
  {
    path: '/amf/editor',
    component: () => import('@/views/amf/business/AmfOnlyOfficeEditor.vue'),
    name: 'AmfOnlyOfficeEditor',
    meta: {
      noCache: true,
      hidden: true,
      canTo: true,
      title: '预览分析方法文件'
    }
  },
  {
    // 独立全屏看板：不作为系统菜单，也不带后台布局、面包屑或标签页。
    path: '/reagent/sample-loan-screen',
    component: () => import('@/views/reagent/sample-loan/screen.vue'),
    name: 'ReagentSampleLoanScreen',
    meta: {
      hidden: true,
      canTo: true,
      noTagsView: true,
      title: '样品领用看板'
    }
  }
]

remainingRouter.push({
  path: '/kb-public',
  name: 'KbPublicShare',
  component: () => import('@/views/kb/space/PublicShare.vue'),
  meta: { title: '知识库分享', hidden: true, noTagsView: true }
})

remainingRouter.push({
  path: '/kb',
  name: 'KbWorkspace',
  component: Layout,
  meta: { hidden: true },
  children: [
    {
      path: 'recycle/:spaceId',
      name: 'KbRecyclePage',
      component: () => import('@/views/kb/space/RecyclePage.vue'),
      meta: { title: '回收站', hidden: true, canTo: true, activeMenu: '/kb/space', noCache: true }
    },
    {
      path: 'space/:spaceId',
      name: 'KbSpaceDetail',
      component: () => import('@/views/kb/space/index.vue'),
      meta: {
        title: '知识库详情',
        tabKey: kbSpaceTabKey,
        hidden: true,
        canTo: true,
        activeMenu: '/kb/space',
        noCache: true
      }
    },
    {
      path: 'space/:spaceId/folder/:folderId',
      name: 'KbFolderDetail',
      component: () => import('@/views/kb/space/index.vue'),
      meta: {
        title: '知识库详情',
        tabKey: kbSpaceTabKey,
        hidden: true,
        canTo: true,
        activeMenu: '/kb/space',
        noCache: true
      }
    },
    {
      path: 'node/:nodeId',
      name: 'KbNodeDetail',
      component: () => import('@/views/kb/space/NodePage.vue'),
      meta: { title: '文档详情', hidden: true, canTo: true, activeMenu: '/kb/space', noCache: true }
    }
  ]
})

export default remainingRouter
