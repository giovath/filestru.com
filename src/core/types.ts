
export type NodeType = 'file' | 'directory'

export interface TreeEntry {
    path: string
    type: NodeType
}

export interface TreeNode {
    name: string
    type: NodeType
    children: TreeNode[]
}

export interface TreeFilterOptions {
    ignoredPatterns: string[]
    maxDepth: number | null
}
