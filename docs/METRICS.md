# Metrics Guide

## What We Measure

### Utilization (%)
How busy each service node is. If a server has concurrency=10 and 8 slots are occupied, utilization = 80%.

- **Under capacity**: utilization stays well below 100%. Requests flow through without waiting.
- **At capacity**: utilization hovers near 100%. Small queue fluctuations appear.
- **Over capacity**: utilization is pegged at 100%. Queues grow unboundedly.

### Queue Length
The number of requests waiting for a free processing slot. Think of it like a line at a restaurant — when all tables (concurrency slots) are full, new arrivals wait in the queue.

- **Balanced**: queues stay near zero.
- **Bottleneck**: the bottleneck node's queue grows linearly over time while other nodes stay idle.

### Throughput (rps)
The rate at which completed requests exit the pipeline. Limited by the slowest node's capacity:

```
max throughput = concurrency / serviceTimeMs * 1000
```

If you push RPS above this, throughput plateaus and queues grow instead.

### Latency (p50, p95)
End-to-end time from request creation to pipeline completion. In the no-queue case, latency ≈ sum of all service times. Under overload, latency grows with queue depth.

- **p50**: the median request latency (50th percentile)
- **p95**: the "tail" latency — 95% of requests are faster than this

## The Three Scenarios

### Balanced
- RPS=50, Server(concurrency=10, 20ms), DB(concurrency=10, 30ms)
- Both nodes comfortably handle the load
- Queues stay near zero, latency ≈ 50ms (20+30)

### Server Bottleneck
- RPS=100, Server(concurrency=2, 50ms), DB(concurrency=20, 10ms)
- Server max throughput = 2/0.05 = 40 rps — well below 100 RPS demand
- Server queue grows rapidly, DB sits mostly idle
- Latency climbs over time due to queueing at the server

### DB Bottleneck
- RPS=100, Server(concurrency=20, 10ms), DB(concurrency=2, 50ms)
- DB max throughput = 2/0.05 = 40 rps — well below 100 RPS demand
- DB queue grows rapidly, server handles requests quickly but they pile up waiting for DB
- Same pattern as server bottleneck, just at a different layer

## Key Insight
The bottleneck node determines system throughput. Adding capacity to non-bottleneck nodes doesn't help. Use the simulator to find which node saturates first, then increase its concurrency or reduce its service time.
