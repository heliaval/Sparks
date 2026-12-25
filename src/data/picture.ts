/** Offers the picture in the phone's share sheet, or downloads it where there is none. Call it straight from a tap. */
export async function savePicture(picture: File): Promise<'shared' | 'cancelled' | 'downloaded'> {
  const share = { files: [picture] }
  // Computers download: their share windows are a detour.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.(share)) {
    try {
      await navigator.share(share)
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
    }
  }
  const url = URL.createObjectURL(picture)
  Object.assign(document.createElement('a'), { href: url, download: picture.name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return 'downloaded'
}
