import { useEffect, useState } from 'react';
import api from './api';

export function useAnimalImage(animal) {
  const path = animal.imagePath ? `${animal.imagePath}?v=${encodeURIComponent(animal.updatedAt || animal.createdAt || '')}` : null;
  const [loaded, setLoaded] = useState(null);
  useEffect(() => {
    if (animal.image || !path) return;
    let active = true;
    api.get(path, { showLoader: false }).then(({ data }) => {
      if (active) setLoaded({ path, image: data.image });
    }).catch(() => { if (active) setLoaded({ path, image: null }); });
    return () => { active = false; };
  }, [path, animal.image]);
  return animal.image || (loaded?.path === path ? loaded.image : null);
}
