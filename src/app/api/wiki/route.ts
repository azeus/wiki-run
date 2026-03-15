import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  const params = new URL(request.url).searchParams
  params.delete('origin') // not needed server-side

  const upstream = `https://en.wikipedia.org/w/api.php?${params.toString()}&format=json`

  try {
    const res = await fetch(upstream, {
      headers: { 'User-Agent': 'WikiRun/1.0 (azoodle.com; contact azmath.syda@gmail.com)' },
      next: { revalidate: 3600 },
    })
    const data = await res.json()
    return NextResponse.json(data)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 502 })
  }
}
