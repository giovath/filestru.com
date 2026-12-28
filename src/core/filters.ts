
import type { TreeNode, TreeFilterOptions } from './types'

export function filterTree(
    root: TreeNode,
    options: TreeFilterOptions,
): TreeNode {
    const ignoredPatterns = options.ignoredPatterns
        .map((pattern) => pattern.trim().toLowerCase())
        .filter(Boolean)

    function isIgnored(name: string): boolean {
        const normalizedName = name.toLowerCase()

        return ignoredPatterns.some((pattern) => {
            if (pattern.startsWith('*.')) {
                return normalizedName.endsWith(pattern.slice(1))
            }

            return normalizedName === pattern
        })
    }

    function cloneNode(
        node: TreeNode,
        depth: number,
    ): TreeNode {
        if (node.type === 'file' || (
            options.maxDepth !== null &&
            depth >= options.maxDepth
        )) {
            return {
                ...node,
                children: [],
            }
        }

        return {
            ...node,
            children: node.children
                .filter((child) => !isIgnored(child.name))
                .map((child) => cloneNode(child, depth + 1)),
        }
    }

    return cloneNode(root, 0)
}
