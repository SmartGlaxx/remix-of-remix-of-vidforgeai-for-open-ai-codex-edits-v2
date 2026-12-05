// Re-record saved inputs only; this helper never calls an asset provider.
export async function renderValidatedClip(render, validate) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await render();
      await validate();
      return;
    } catch (error) {
      if (attempt === 1) throw error;
    }
  }
}