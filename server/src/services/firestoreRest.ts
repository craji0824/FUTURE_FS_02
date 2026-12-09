import { getFirebaseConfig } from '../config/firebase.ts';

export const SERVER_TIMESTAMP_SENTINEL = { __serverTimestamp: true } as const;

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { timestampValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

function getBaseUrls() {
  const config = getFirebaseConfig();
  const dbId = config.firestoreDatabaseId || '(default)';
  const docRoot = `projects/${config.projectId}/databases/${dbId}/documents`;
  const restBase = `https://firestore.googleapis.com/v1/${docRoot}`;
  return { docRoot, restBase };
}

function encodeValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (Number.isInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (val instanceof Date) {
    return { timestampValue: val.toISOString() };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => encodeValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      fields[k] = encodeValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function decodeValue(val: FirestoreValue | undefined): unknown {
  if (!val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    return (val.arrayValue.values ?? []).map((item) => decodeValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields ?? {})) {
      out[k] = decodeValue(v);
    }
    return out;
  }
  return null;
}

function decodeDocument(doc: FirestoreDocument): Record<string, any> {
  const id = doc.name ? doc.name.split('/').pop() || '' : '';
  const out: Record<string, any> = { id };
  for (const [k, v] of Object.entries(doc.fields ?? {})) {
    out[k] = decodeValue(v);
  }
  return out;
}

async function firestoreFetch(url: string, idToken: string, init?: RequestInit) {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const message =
      errBody?.error?.message || `Firestore REST error (${res.status})`;
    const error = new Error(message) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }
  return res.json();
}

export async function firestoreGetDoc(
  collection: string,
  docId: string,
  idToken: string
): Promise<Record<string, any> | null> {
  const { restBase } = getBaseUrls();
  const res = await fetch(
    `${restBase}/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`,
    {
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    }
  );
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const error = new Error(
      errBody?.error?.message || `Failed to read ${collection}/${docId}`
    ) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }
  const doc = (await res.json()) as FirestoreDocument;
  return decodeDocument(doc);
}

export async function firestoreQueryCollection(
  collection: string,
  idToken: string,
  options?: {
    whereEquals?: Array<{ field: string; value: string }>;
    limit?: number;
  }
): Promise<Array<Record<string, any>>> {
  const { restBase } = getBaseUrls();
  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId: collection }],
    limit: options?.limit ?? 250,
  };

  if (options?.whereEquals && options.whereEquals.length > 0) {
    const filters = options.whereEquals.map((cond) => ({
      fieldFilter: {
        field: { fieldPath: cond.field },
        op: 'EQUAL',
        value: { stringValue: cond.value },
      },
    }));
    structuredQuery.where =
      filters.length === 1
        ? filters[0]
        : { compositeFilter: { op: 'AND', filters } };
  }

  const results = (await firestoreFetch(`${restBase}:runQuery`, idToken, {
    method: 'POST',
    body: JSON.stringify({ structuredQuery }),
  })) as Array<{ document?: FirestoreDocument }>;

  return results
    .filter((entry) => Boolean(entry.document))
    .map((entry) => decodeDocument(entry.document!));
}

export async function firestoreCommitWrite(
  collection: string,
  docId: string,
  data: Record<string, unknown>,
  idToken: string,
  mode: 'create' | 'update'
): Promise<Record<string, any>> {
  const { docRoot, restBase } = getBaseUrls();
  const docName = `${docRoot}/${collection}/${docId}`;

  const fields: Record<string, FirestoreValue> = {};
  const fieldPaths: string[] = [];
  const fieldTransforms: Array<{ fieldPath: string; setToServerValue: 'REQUEST_TIME' }> = [];

  for (const [key, value] of Object.entries(data)) {
    if (value === SERVER_TIMESTAMP_SENTINEL) {
      fieldTransforms.push({ fieldPath: key, setToServerValue: 'REQUEST_TIME' });
    } else if (value !== undefined) {
      fields[key] = encodeValue(value);
      fieldPaths.push(key);
    }
  }

  const write: Record<string, unknown> = {
    update: {
      name: docName,
      fields,
    },
    currentDocument: { exists: mode === 'update' },
  };

  if (mode === 'update' && fieldPaths.length > 0) {
    write.updateMask = { fieldPaths };
  }
  if (fieldTransforms.length > 0) {
    write.updateTransforms = fieldTransforms;
  }

  await firestoreFetch(`${restBase}:commit`, idToken, {
    method: 'POST',
    body: JSON.stringify({ writes: [write] }),
  });

  const saved = await firestoreGetDoc(collection, docId, idToken).catch(() => null);
  return saved ?? { id: docId, ...data };
}

export async function firestoreDeleteDoc(
  collection: string,
  docId: string,
  idToken: string
): Promise<void> {
  const { restBase } = getBaseUrls();
  await firestoreFetch(
    `${restBase}/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`,
    idToken,
    { method: 'DELETE' }
  );
}
