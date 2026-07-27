import type { Connection, Edge } from '@xyflow/react'
import { addEdge } from '@xyflow/react'

export const FLOW_EDGE_STYLE = {
  stroke: '#42b864',
  strokeWidth: 2,
}

export const defaultEdgeOptions = {
  animated: true,
  style: FLOW_EDGE_STYLE,
}

export function appendFlowEdge(edges: Edge[], params: Connection): Edge[] {
  return addEdge(
    {
      ...params,
      animated: defaultEdgeOptions.animated,
      style: defaultEdgeOptions.style,
    },
    edges,
  )
}

export const NODE_TYPE_META = {
  start: {
    label: 'Start',
    accent: 'var(--color-surface-raised)',
    muted: 'var(--color-feedback-success-muted)',
  },
  simple: {
    label: 'Simple Reply',
    accent: '#0a474c',
    muted: '#ebf5f3',
  },
  media: {
    label: 'Media Reply',
    accent: '#1876f2',
    muted: '#e8f2ff',
  },
  interactive: {
    label: 'Interactive Reply',
    accent: '#7c3aed',
    muted: '#f3e8ff',
  },
  lead: {
    label: 'Lead Capture',
    accent: '#059669',
    muted: '#d1fae5',
  },
} as const
