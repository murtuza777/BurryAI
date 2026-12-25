import { NextRequest } from "next/server"
import { proxyToWorker } from "@/lib/worker-api-proxy"

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return proxyToWorker(request, `loans/${id}`)
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return proxyToWorker(request, `loans/${id}`)
}
