<template>
  <Dialog
    v-model="visible"
    :title="editingId ? '编辑知识库模板' : '新建知识库模板'"
    width="860px"
    destroy-on-close
  >
    <el-form label-width="100px">
      <el-form-item label="模板名称" required
        ><el-input v-model="form.name" maxlength="120"
      /></el-form-item>
      <el-form-item label="模板状态"
        ><el-switch v-model="form.enabled" active-text="启用" inactive-text="停用"
      /></el-form-item>
      <el-form-item label="显示顺序"
        ><el-input-number v-model="form.sortOrder" :min="0" :precision="0"
      /></el-form-item>
      <el-form-item label="模板封面">
        <el-select v-model="form.cover"
          ><el-option
            v-for="item in covers"
            :key="item.value"
            :label="item.label"
            :value="item.value"
        /></el-select>
      </el-form-item>
      <el-form-item label="模板简介"
        ><el-input v-model="form.description" type="textarea" maxlength="500"
      /></el-form-item>
      <el-form-item label="模板文档">
        <div class="w-full">
          <el-table :data="form.documents">
            <el-table-column type="index" width="60" />
            <el-table-column prop="title" label="文档标题" />
            <el-table-column label="操作" width="170"
              ><template #default="{ $index }">
                <el-button link @click="openDocument($index)">编辑</el-button>
                <el-button link type="danger" @click="form.documents.splice($index, 1)"
                  >删除</el-button
                >
              </template></el-table-column
            >
          </el-table>
          <el-button class="mt-8px" :disabled="form.documents.length >= 30" @click="openDocument()"
            >添加模板文档</el-button
          >
        </div>
      </el-form-item>
    </el-form>
    <template #footer
      ><el-button @click="visible = false">取消</el-button
      ><el-button type="primary" :loading="saving" @click="save">保存</el-button></template
    >
  </Dialog>

  <Dialog
    v-model="documentOpen"
    :title="documentIndex == null ? '添加模板文档' : '编辑模板文档'"
    width="760px"
    destroy-on-close
    @closed="destroy"
  >
    <el-form label-width="90px">
      <el-form-item label="文档标题"
        ><el-input v-model="document.title" maxlength="255"
      /></el-form-item>
      <el-form-item label="文档正文">
        <div class="w-full border">
          <Toolbar :editor="editor" :default-config="toolbar" />
          <Editor
            v-model="document.body"
            class="h-260px"
            :default-config="config"
            @on-created="setEditor"
          />
        </div>
      </el-form-item>
    </el-form>
    <template #footer
      ><el-button @click="documentOpen = false">取消</el-button
      ><el-button type="primary" @click="saveDocument">确定</el-button></template
    >
  </Dialog>
</template>
<script setup lang="ts">
import { onBeforeUnmount, reactive, ref, shallowRef } from 'vue'
import { Editor, Toolbar } from '@wangeditor-next/editor-for-vue'
import type { IDomEditor, IEditorConfig, IToolbarConfig } from '@wangeditor-next/editor'
import '@wangeditor-next/editor/dist/css/style.css'
import { useMessage } from '@/hooks/web/useMessage'
import {
  getTemplate,
  saveTemplate,
  type TemplateInput,
  type TemplateStarter
} from '@/api/kb/workspace'

const emit = defineEmits<{ saved: [] }>()
const message = useMessage()
const visible = ref(false)
const documentOpen = ref(false)
const saving = ref(false)
const orgId = ref<number>()
const editingId = ref<number>()
const documentIndex = ref<number>()
const editor = shallowRef<IDomEditor>()
const covers = [
  { value: 'BLUE', label: '蓝色' },
  { value: 'GREEN', label: '绿色' },
  { value: 'AMBER', label: '琥珀' },
  { value: 'SLATE', label: '灰色' }
] as const
const toolbar: Partial<IToolbarConfig> = {
  excludeKeys: [
    'group-image',
    'group-video',
    'uploadImage',
    'insertImage',
    'uploadVideo',
    'insertVideo'
  ]
}
const config: Partial<IEditorConfig> = { placeholder: '输入模板正文' }
const form = reactive<TemplateInput>({
  name: '',
  description: '',
  enabled: true,
  sortOrder: 0,
  cover: 'BLUE',
  documents: []
})
const document = reactive<TemplateStarter>({ title: '', body: '' })

async function open(organization: number, id?: number) {
  orgId.value = organization
  editingId.value = id
  if (id) {
    const value = await getTemplate(organization, id)
    const { name, description, enabled, sortOrder, cover } = value.template
    Object.assign(form, {
      name,
      description,
      enabled,
      sortOrder,
      cover,
      documents: value.documents
    })
  } else {
    Object.assign(form, {
      name: '',
      description: '',
      enabled: true,
      sortOrder: 0,
      cover: 'BLUE',
      documents: []
    })
  }
  visible.value = true
}
function openDocument(index?: number) {
  documentIndex.value = index
  Object.assign(document, index == null ? { title: '', body: '' } : form.documents[index])
  documentOpen.value = true
}
function saveDocument() {
  const title = document.title.trim()
  const markup = document.body.trim()
  if (!title || editor.value?.isEmpty() || !markup || markup.length > 100000) {
    message.warning('请填写标题及正文，正文最多 10 万字符')
    return
  }
  if (/<(?:img|video|audio|iframe|object|embed)\b/i.test(markup)) {
    message.warning('模板正文暂不支持图片或媒体')
    return
  }
  const item = { title, body: markup }
  if (documentIndex.value == null) form.documents.push(item)
  else form.documents[documentIndex.value] = item
  documentOpen.value = false
}
function setEditor(value: IDomEditor) {
  editor.value = value
}
function destroy() {
  editor.value?.destroy()
  editor.value = undefined
}
async function save() {
  if (!orgId.value || !form.name.trim()) {
    message.warning('请填写模板名称')
    return
  }
  saving.value = true
  try {
    await saveTemplate(orgId.value, { ...form, name: form.name.trim() }, editingId.value)
    visible.value = false
    emit('saved')
  } finally {
    saving.value = false
  }
}
onBeforeUnmount(destroy)
defineExpose({ open })
</script>
