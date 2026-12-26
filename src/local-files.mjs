import { nameKey } from './renaming.mjs';

function sameVersion(first, second) {
  return first.size === second.size && first.lastModified === second.lastModified;
}

export async function assertDestinationFree(directory, target, sourceName) {
  for await (const [name] of directory.entries()) {
    if (name !== sourceName && nameKey(name) === nameKey(target)) {
      throw new Error(`Le nom cible existe désormais : ${name}`);
    }
  }
}

export async function renameFile(directory, source, target) {
  await assertDestinationFree(directory, target, source.name);
  if (typeof source.handle.move === 'function') {
    try {
      await source.handle.move(target);
      return;
    } catch (error) {
      if (error.name !== 'NotSupportedError') throw error;
    }
  }

  if (nameKey(source.name) === nameKey(target)) {
    throw new Error('Ce navigateur ne peut pas appliquer directement un changement limité à la casse ou aux accents combinés.');
  }

  const original = await source.handle.getFile();
  // The browser has no exclusive-create operation. Recheck the destination as
  // close as possible to creation and use an exclusive writer when supported.
  await assertDestinationFree(directory, target);
  const destination = await directory.getFileHandle(target, { create: true });
  const empty = await destination.getFile();
  if (empty.size !== 0) throw new Error(`Le fichier cible existe désormais : ${target}`);

  let writer;
  let verifiedCopy;
  try {
    writer = await destination.createWritable({ mode: 'exclusive' });
    await writer.write(original);
    await writer.close();
    writer = null;

    const copy = await destination.getFile();
    if (copy.size !== original.size) throw new Error('La copie n’a pas la taille de l’original.');
    verifiedCopy = copy;
    const currentSource = await source.handle.getFile();
    if (!sameVersion(original, currentSource)) throw new Error('Le fichier source a changé pendant la copie.');
    const currentCopy = await destination.getFile();
    if (!sameVersion(copy, currentCopy)) throw new Error('La copie a changé avant la fin du renommage.');
    await directory.removeEntry(source.name);
  } catch (error) {
    try {
      if (writer) await writer.abort();
    } catch { /* The writer may already be closed or aborted. */ }

    try {
      const current = await destination.getFile();
      if (sameVersion(current, verifiedCopy ?? empty)) {
        await directory.removeEntry(target);
      } else {
        throw new Error('La destination a changé.');
      }
    } catch (cleanupError) {
      if (cleanupError.name !== 'NotFoundError') {
        throw new Error(`${error.message} Vérifie également la destination « ${target} ».`);
      }
    }
    throw error;
  }
}
