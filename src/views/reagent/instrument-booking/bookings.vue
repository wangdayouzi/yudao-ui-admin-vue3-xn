<template>
  <el-tabs v-model="view">
    <el-tab-pane label="预约记录" name="bookings" />
    <el-tab-pane label="暂停预约" name="instruments" />
  </el-tabs>
  <BookingWorkspace :key="view" :mode="view" />
</template>
<script setup lang="ts">
import BookingWorkspace from './Workspace.vue'
const view = ref<'bookings' | 'instruments'>('bookings')
</script>
