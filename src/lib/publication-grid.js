// La rejilla de publicaciones no puede asumir que un documento traiga `modules`:
// los documentos antiguos (o la primera entrega desde la caché de Firestore)
// pueden venir sin esa llave. Estas funciones concentran el acceso defensivo para
// que la vista del canal pinte igual, con la insignia MEDIA, en vez de tronar.
export const publicationModuleTotal = 17

export function publicationBadge(publication) {
  return publication?.modules?.['3']?.data?.type || 'MEDIA'
}

export function publicationProgress(publication) {
  const complete = Object.values(publication?.modules || {}).filter(
    (module) => module?.status !== 'pending',
  ).length
  return {
    complete,
    total: publicationModuleTotal,
    percent: (complete / publicationModuleTotal) * 100,
  }
}
