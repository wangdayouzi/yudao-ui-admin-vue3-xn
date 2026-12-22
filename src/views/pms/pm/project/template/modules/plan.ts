export interface PlanRow {
  name: string
  phase?: string
  role?: string
  reviewRole?: string
  days?: number
  parentNo?: number
  milestone?: boolean
  requireFile?: boolean
  assignee?: number
  reviewer?: number
}
