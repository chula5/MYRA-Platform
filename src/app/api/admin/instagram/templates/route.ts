// INSTAGRAM STUDIO — a new template: a picture of a post Chloe likes, sent as a form so the
// file comes with its name and notes. The page shrinks the picture before it leaves the
// browser (Vercel refuses a request over 4.5MB).

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import { addTemplate, loadState } from '@/lib/instagram-studio/store'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  let form: FormData
  try { form = await req.formData() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }
  const file = form.get('file')
  if (!(file instanceof File) || !file.type.startsWith('image/')) return NextResponse.json({ error: 'Choose a picture' }, { status: 400 })
  const result = await addTemplate({
    data: Buffer.from(await file.arrayBuffer()),
    contentType: file.type,
    name: String(form.get('name') ?? ''),
    notes: String(form.get('notes') ?? '') || null,
    usePieces: form.get('usePieces') === '1',
  })
  return NextResponse.json({ ...(await loadState()), error: result.error })
}
