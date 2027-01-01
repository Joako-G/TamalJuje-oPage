const MAX_SIDE = 1200
const QUALITY = 0.82

/**
 * Achica la foto antes de subirla. Las del celular pesan varios megas: pasan el límite del
 * bucket y cada cliente las tendría que bajar enteras.
 */
export async function resizePhoto(file: File): Promise<Blob> {
  const image = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('El navegador no puede procesar la foto.')
  // JPEG no tiene transparencia: sin fondo, un PNG recortado quedaría en negro.
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No se pudo convertir la foto.'))), 'image/jpeg', QUALITY)
  })
}
