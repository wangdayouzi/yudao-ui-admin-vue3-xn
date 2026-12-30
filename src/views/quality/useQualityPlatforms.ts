import type { QualityPlatform } from '@/api/quality'
import { getPlatforms } from '@/api/quality'

export function useQualityPlatforms(isCurrent: () => boolean) {
  const platforms = ref<QualityPlatform[]>([])
  onMounted(async () => {
    const result = await getPlatforms()
    if (isCurrent()) platforms.value = result
  })
  return platforms
}
