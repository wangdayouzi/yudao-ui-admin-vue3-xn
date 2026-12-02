<template>
  <section v-if="recyclePage">
    <el-table :data="recycled">
      <el-table-column prop="title" label="名称" />
      <el-table-column label="回收时间">
        <template #default="{ row }">{{ kbTime(row.recycledAt) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="180">
        <template #default="{ row }">
          <el-button link @click="chooseRestore(row)">恢复</el-button>
          <el-button link type="danger" @click="purge(row)">永久删除</el-button>
        </template>
      </el-table-column>
    </el-table>
  </section>

  <Dialog v-model="restoreOpen" title="选择恢复位置" width="500px">
    <el-select v-model="restoreParent" class="!w-full" clearable placeholder="恢复到库根目录">
      <el-option v-for="node in destinations" :key="node.id" :label="node.title" :value="node.id" />
    </el-select>
    <template #footer><el-button type="primary" @click="restore">恢复</el-button></template>
  </Dialog>

  <Dialog v-model="archiveOpen" title="导入归档 ZIP" width="520px">
    <p class="mb-10px text-13px text-[var(--el-text-color-secondary)]">
      仅支持新版知识库导出的归档 ZIP。普通 ZIP 请先解压，再使用「导入本地文件夹」。
    </p>
    <div class="flex flex-wrap items-center gap-12px">
      <el-select v-model="archiveParent" class="!w-210px" clearable placeholder="导入到库根目录">
        <el-option
          v-for="node in destinations"
          :key="node.id"
          :label="node.title"
          :value="node.id"
        />
      </el-select>
      <el-button :disabled="busy" @click="fileInput?.click()">导入 ZIP</el-button>
      <input
        ref="fileInput"
        type="file"
        accept=".zip,application/zip"
        hidden
        @change="importArchive"
      />
    </div>
  </Dialog>
</template>

<script setup lang="ts">
import { useMessage } from '@/hooks/web/useMessage'
import { ref, onMounted } from 'vue'
import request from '@/config/axios'
import { computed } from 'vue'
import type { KbNode } from '@/api/kb/node'
import type { KbSpace } from '@/api/kb/space'
import { kbTime } from './kbTime'

const props = defineProps<{ space: KbSpace; nodes: KbNode[]; recyclePage?: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const message = useMessage()
const restoreOpen = ref(false)
const restoreEntry = ref<Recycled>()
const restoreParent = ref<number>()
const archiveParent = ref<number>()
const destinations = computed(() =>
  props.nodes.filter((node) => node.type === 'FOLDER' && node.actions.includes('UPLOAD'))
  )
const archiveOpen = ref(false)
const busy = ref(false)
const fileInput = ref<HTMLInputElement>()
interface Recycled {
  id: number
  parentId?: number
  revision: number
  title: string
  recycledAt: string
}
const recycled = ref<Recycled[]>([])

onMounted(() => {
  if (props.recyclePage) void openRecycle()
})

async function openRecycle() {
  recycled.value = await request.get({
    url: '/kb/operation/recycle',
    params: { spaceId: props.space.id }
  })
}

function chooseRestore(item: Recycled) {
  restoreEntry.value = item
  restoreParent.value = destinations.value.find((node) => node.id === item.parentId)?.id
  restoreOpen.value = true
}

async function restore() {
  const item = restoreEntry.value
  if (!item) return
  await request.post({
    url: '/kb/operation/recycle/restore',
    params: { id: item.id },
    data: {
      spaceId: props.space.id,
      targetParentId: restoreParent.value || undefined,
      revision: item.revision
    }
  })
  restoreOpen.value = false
  await openRecycle()
  emit('changed')
}

async function purge(item: Recycled) {
  await message.confirm('永久删除该条目和其中的内容？')
  await request.delete({
    url: '/kb/operation/recycle',
    params: { spaceId: props.space.id, id: item.id, revision: item.revision }
  })
  await openRecycle()
}

async function importArchive(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  busy.value = true
  try {
    const count = await request.post<number>({
      url: '/kb/operation/archive',
      params: { spaceId: props.space.id, parentId: archiveParent.value || undefined },
      headers: { 'Content-Type': 'application/zip' },
      data: file,
      // 与大文件导出保持一致，避免 150s 默认超时中断 ZIP 导入。
      timeout: 600_000
    })
    message.success('已导入 ' + count + ' 篇文档')
    emit('changed')
  } finally {
    busy.value = false
  }
}

/** 入口已收进库详情顶部「更多」，这里只负责打开对话框，内部归档逻辑不变。 */
function openArchive(parentId?: number) {
  archiveParent.value = parentId
  archiveOpen.value = true
}

defineExpose({ openArchive })
</script>
