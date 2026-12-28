
import type { TreeEntry, TreeNode } from './types'

export function buildTree(
    entries: TreeEntry[],
    rootName: string,
): TreeNode {
    const root: TreeNode = {
        name: rootName,
        type: 'directory',
        children: [],
    }

    for (const entry of entries) {
        const parts = entry.path
            .replace(/\\/g, '/')
            .split('/')
            .filter((part) => part !== '' && part !== '.')

        if (parts.length === 0 || parts.includes('..')) {
            continue
        }

        let current = root

        for (let index = 0; index < parts.length; index++) {
            const name = parts[index]
            const isLast = index === parts.length - 1
            const type = isLast ? entry.type : 'directory'

            if (current.type !== 'directory') {
                throw new Error(
                    `Não é possível adicionar itens dentro do arquivo "${current.name}".`,
                )
            }

            let child = current.children.find(
                (item) => item.name === name,
            )

            if (!child) {
                child = {
                    name,
                    type,
                    children: [],
                }

                current.children.push(child)
            } else if (child.type !== type) {
                throw new Error(
                    `Conflito de tipo para o item "${name}".`,
                )
            }

            current = child
        }
    }

    return root
}
