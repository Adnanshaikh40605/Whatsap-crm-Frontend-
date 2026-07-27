import { useCallback, useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  type Connection,
  type Node,
  type Edge,
} from '@xyflow/react'
import { automationApi } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { orgQueryKey } from '../lib/queryKeys'
import { useToast } from '../components/common'
import type { BotFlow } from '../types/bot'
import { FlowBuilderToolbar } from '../components/flow-builder/FlowBuilderToolbar'
import { flowNodeTypes } from '../components/flow-builder/FlowBuilderNodes'
import { defaultEdgeOptions } from '../components/flow-builder/constants'

function createDefaultStartNode(trigger: string): Node {
  return {
    id: 'start',
    type: 'start',
    position: { x: 80, y: 220 },
    data: { trigger },
  }
}

function getNextNodePosition(nodes: Node[]): { x: number; y: number } {
  const lastNode = nodes[nodes.length - 1]
  if (!lastNode) return { x: 320, y: 220 }
  return {
    x: lastNode.position.x + 280,
    y: lastNode.position.y + (nodes.length % 2 === 0 ? 40 : -40),
  }
}

export function FlowBuilderPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { organization } = useAuth()
  const orgId = organization?.id
  const toast = useToast()
  const [addMenuOpen, setAddMenuOpen] = useState(false)

  const { data: flowRes, isLoading } = useQuery({
    queryKey: orgQueryKey(orgId, 'bot-flow', id),
    queryFn: () => automationApi.getBotFlow(id!).then((r) => r.data.data ?? r.data),
    enabled: Boolean(id && orgId),
  })

  const flow = flowRes as BotFlow | undefined
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])

  useEffect(() => {
    if (!flow?.flow_data) return
    const savedNodes = (flow.flow_data.nodes ?? []) as Node[]
    setNodes(
      savedNodes.length > 0
        ? savedNodes
        : [createDefaultStartNode(flow.start_trigger || 'hi')],
    )
    setEdges((flow.flow_data.edges ?? []) as Edge[])
  }, [flow, setNodes, setEdges])

  const saveMutation = useMutation({
    mutationFn: () => automationApi.saveFlow(id!, { version: 1, nodes, edges }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: orgQueryKey(orgId, 'bot-flow', id) })
      toast.success('Bot flow saved')
    },
    onError: () => toast.error('Could not save bot flow'),
  })

  const toggleMutation = useMutation({
    mutationFn: () => automationApi.toggleBotFlow(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: orgQueryKey(orgId, 'bot-flow', id) })
      queryClient.invalidateQueries({ queryKey: orgQueryKey(orgId, 'bot-flows') })
    },
    onError: () => toast.error('Could not change flow status'),
  })

  const onConnect = useCallback(
    (params: Connection) =>
      setEdges((eds) =>
        addEdge(
          {
            ...params,
            animated: defaultEdgeOptions.animated,
            style: defaultEdgeOptions.style,
          },
          eds,
        ),
      ),
    [setEdges],
  )

  const addNode = (type: 'simple' | 'media' | 'interactive') => {
    const position = getNextNodePosition(nodes)
    const newNode: Node = {
      id: `node-${Date.now()}`,
      type,
      position,
      data:
        type === 'interactive'
          ? {
              title: 'Interactive Reply',
              content: 'Please select an option',
              options: ['Option 1', 'Option 2'],
              replyType: 'interactive',
            }
          : type === 'media'
            ? {
                title: 'Media Reply',
                content: 'Media caption',
                mediaType: 'image',
                mediaUrl: '',
                replyType: 'media',
              }
            : {
                title: 'Simple Reply',
                content: 'Enter your reply message',
                replyType: 'simple',
              },
    }
    setNodes((nds) => [...nds, newNode])
    setAddMenuOpen(false)
  }

  if (isLoading) {
    return (
      <div className="flow-builder-loading">
        <div className="flow-builder-loading-card">
          <div className="flow-builder-loading-spinner" />
          <p>Loading flow builder...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flow-builder-page">
      <FlowBuilderToolbar
        flowTitle={flow?.title}
        trigger={flow?.start_trigger}
        isActive={flow?.is_active}
        addMenuOpen={addMenuOpen}
        saving={saveMutation.isPending}
        toggling={toggleMutation.isPending}
        onBack={() => navigate('/whatsapp-crm/bot-flows')}
        onToggleAddMenu={() => setAddMenuOpen((open) => !open)}
        onAddNode={addNode}
        onToggleStatus={() => toggleMutation.mutate()}
        onSave={() => saveMutation.mutate()}
      />

      <div className="flow-builder-canvas-wrap">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          nodeTypes={flowNodeTypes}
          defaultEdgeOptions={defaultEdgeOptions}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          minZoom={0.4}
          maxZoom={1.5}
          proOptions={{ hideAttribution: true }}
          className="flow-builder-canvas"
        >
          <Background gap={24} size={1.5} color="#d9ebe7" />
          <Controls className="flow-builder-controls" showInteractive={false} />
          <MiniMap
            className="flow-builder-minimap"
            nodeColor={(node) => {
              if (node.type === 'start') return '#42b864'
              if (node.type === 'media') return '#1876f2'
              if (node.type === 'interactive') return '#7c3aed'
              return '#0a474c'
            }}
            maskColor="rgba(10, 71, 76, 0.08)"
          />
        </ReactFlow>

        <div className="flow-builder-hint">
          <span>Drag nodes to arrange</span>
          <span className="flow-builder-hint-dot" />
          <span>Connect handles to build paths</span>
        </div>
      </div>
    </div>
  )
}
