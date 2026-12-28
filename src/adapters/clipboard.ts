
export async function copyToClipboard(text: string): Promise<void> {
  if (!navigator.clipboard?.writeText) {
    throw new Error(
      'A cópia automática não está disponível neste navegador.',
    )
  }

  try {
    await navigator.clipboard.writeText(text)
  } catch {
    throw new Error(
      'Não foi possível copiar o conteúdo. Verifique as permissões do navegador.',
    )
  }
}
