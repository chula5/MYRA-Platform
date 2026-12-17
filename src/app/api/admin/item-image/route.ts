import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'

// Admin-only: fetch an item's product photo and hand it back as a file
// download (a plain <a download> can't save cross-origin images).
export async function GET(req: NextRequest) {
  if (!(await isAdminRequest())) return new NextResponse('Forbidden', { status: 403 })

  const url = req.nextUrl.searchParams.get('url')
  const name = (req.nextUrl.searchParams.get('name') || 'item')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'item'
  if (!url) return new NextResponse('Missing url', { status: 400 })

  let target: URL
  try {
    target = new URL(url)
  } catch {
    return new NextResponse('Bad url', { status: 400 })
  }
  if (target.protocol !== 'https:' || /^(localhost|127\.|10\.|192\.168\.|169\.254\.|\[)/.test(target.hostname)) {
    return new NextResponse('Forbidden', { status: 403 })
  }

  try {
    const res = await fetch(target, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36' },
    })
    const type = res.headers.get('content-type') || ''
    if (!res.ok || !type.startsWith('image/')) return new NextResponse('Image not found', { status: 404 })
    const ext = (type.split('/')[1] || 'jpg').split(';')[0].replace('jpeg', 'jpg').replace('svg+xml', 'svg')
    const buffer = await res.arrayBuffer()
    return new NextResponse(buffer, {
      headers: {
        'Content-Type': type,
        'Content-Disposition': `attachment; filename="${name}.${ext}"`,
        'Cache-Control': 'private, no-store',
      },
    })
  } catch {
    return new NextResponse('Failed to fetch image', { status: 502 })
  }
}
