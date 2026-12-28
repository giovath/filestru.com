
import type { TreeNode } from './types'

export function formatTree(root: TreeNode): string {
    const lines: string[] = [`${root.name}/`]

    function visit(node: TreeNode, prefix: string): void {
        const sortedChildren = [...node.children].sort((a, b) => {
            if (a.type !== b.type) {
                return a.type === 'directory' ? -1 : 1
            }

            return a.name.localeCompare(b.name, undefined, {
                numeric: true,
                sensitivity: 'base',
            })
        })

        sortedChildren.forEach((child, index) => {
            const isLast = index === sortedChildren.length - 1
            const connector = isLast ? '└── ' : '├── '
            const suffix = child.type === 'directory' ? '/' : ''

            lines.push(`${prefix}${connector}${child.name}${suffix}`)

            if (child.type === 'directory') {
                const nextPrefix = prefix + (isLast ? '    ' : '│   ')
                visit(child, nextPrefix)
            }
        })
    }

    visit(root, '')

    return lines.join('\n')
}
