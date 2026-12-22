# Spring Cloud 微服务架构

> 本项目当前使用 **Spring Cloud 2026.0.0 + Spring Cloud Alibaba 2025.1.0.0 + Spring Boot 4.2.0** 构建微服务体系。
> 核心组件：Nacos（注册/配置中心）、Spring Cloud Gateway（网关）、OpenFeign（服务间调用）

---

<!-- VISUAL:BEGIN ms-02-cloud-arch -->
![图解：ai-customer-service 微服务全景架构](assets/images/02-springcloud-panorama.png)

> **🖼️ 一图看懂（对照图中模块阅读）**：一张全局架构图看懂本项目 11 个运行中服务如何各司其职：唯一入口网关、AI 客服检索线、电商交易线以及共享基础设施层。

- **唯一流量入口**：`ai-cs-gateway`（:8080）负责 JWT 验签、限流、CORS 与路由转发，下游微服务只信任网关透传的 `X-User-Id`。
- **AI 客服线**：`chat`（:8083）编排对话/RAG/Agent，通过 Feign 调用 `search`、`order`、`product`、`message`、`notify`。
- **电商交易线**：`order`（:8087）串联 `product`（扣库存）与 `pay`（四渠道支付），经 RocketMQ 异步驱动通知与工单。

> 💡 **核心记忆点**：微服务拆分的黄金原则：按业务域高内聚拆服务（独立库/独立部署），通过网关聚合对外、通过 Feign/MQ 协作对内。

<!-- VISUAL:END ms-02-cloud-arch -->

---

## 一、为什么需要微服务？

### 单体 vs 微服务

```
【单体架构】                    【微服务架构（本项目）】
┌─────────────────┐           ┌──────┐ ┌──────┐ ┌──────┐
│  用户  订单  商品  │           │ User │ │Order │ │ Chat │ ...
│  搜索  消息  AI   │    →     └──┬───┘ └──┬───┘ └──┬───┘
│  全部在一个 JAR   │              └────────┼────────┘
└─────────────────┘                       │
                                    ┌─────▼─────┐
                                    │  Gateway   │
                                    └───────────┘
```

| 对比项 | 单体           | 微服务           |
| --- | ------------ | ------------- |
| 部署  | 整体部署，改一行重启全部 | 独立部署，互不影响     |
| 开发  | 代码耦合，冲突多     | 各团队独立开发       |
| 扩展  | 只能整体扩容       | 哪个服务压力大扩哪个    |
| 复杂度 | 低            | 高（需要注册中心、网关等） |

---

## 二、本项目的微服务全景

```
                        用户浏览器
                            │
                    ┌───────▼───────┐
                    │   Gateway     │  ← 统一入口 :8080
                    │  路由 + 鉴权   │
                    └───────┬───────┘
                            │
            ┌───────────────┼───────────────┐
            │               │               │
    ┌───────▼──┐    ┌──────▼───┐    ┌──────▼───┐
    │   User   │    │   Chat   │    │  Order   │  ...
    │  :8081   │    │  :8083   │    │  :8087   │
    └──────────┘    └──────────┘    └──────────┘
            │               │               │
            └───────────────┼───────────────┘
                            │
                    ┌───────▼───────┐
                    │    Nacos      │  ← 注册中心 + 配置中心
                    │    :8848      │
                    └───────────────┘
```

---

## 三、Nacos 注册中心

### 3.1 是什么？

Nacos 解决两个问题：

1. **服务注册与发现**：服务启动时告诉 Nacos "我在哪"，调用方从 Nacos 查 "它在哪"
2. **配置中心**：集中管理所有服务的配置，修改后实时推送

### 3.2 项目中的配置

```yaml
# ai-cs-gateway/src/main/resources/application.yml
spring:
  cloud:
    nacos:
      discovery:
        server-addr: 127.0.0.1:8848   # Nacos 地址
        namespace: aics                # 命名空间（隔离环境）
        group: DEFAULT_GROUP           # 分组
      config:
        server-addr: 127.0.0.1:8848
        namespace: aics
        group: DEFAULT_GROUP
        file-extension: yml            # 配置文件格式
```

### 3.3 工作流程

```
1. ai-cs-user 启动 → 向 Nacos 注册："我是 ai-cs-user，地址 192.168.1.10:8081"
2. ai-cs-chat 启动 → 向 Nacos 注册："我是 ai-cs-chat，地址 192.168.1.10:8083"
3. Gateway 需要转发到 user → 问 Nacos："ai-cs-user 在哪？" → 得到地址 → 转发
4. 每 30 秒发心跳，Nacos 发现服务挂了就摘除
```

### 3.4 本地开发技巧

```yaml
# 本地开发时可以关闭 Nacos（不用启动 Nacos 也能跑）
spring:
  cloud:
    nacos:
      discovery:
        enabled: false   # 关闭注册
      config:
        enabled: false   # 关闭配置拉取
```

---

## 四、Spring Cloud Gateway 网关

### 4.1 网关的作用

```
没有网关：前端要记住每个服务的端口
  用户相关 → localhost:8081
  AI对话  → localhost:8083
  订单相关 → localhost:8087

有了网关：前端只访问一个地址
  所有请求 → localhost:8080 → 网关自动路由到对应服务
```

### 4.2 本项目的网关配置

```yaml
# ai-cs-gateway/src/main/resources/application.yml
spring:
  cloud:
    gateway:
      discovery:
        locator:
          enabled: true              # 开启服务发现路由
          lower-case-service-id: true # 服务名转小写
      globalcors:
        cors-configurations:
          '[/**]':
            allowed-origins: "*"     # 允许跨域（开发用）
            allowed-methods: "*"
            allowed-headers: "*"
            allow-credentials: true
```

### 4.3 路由规则

开启 `discovery.locator.enabled=true` 后，自动生成路由：

```
http://localhost:8080/ai-cs-user/api/user/login
                      ^^^^^^^^^^
                      服务名（Nacos 中注册的）

→ 网关自动转发到 → http://ai-cs-user实例:8081/api/user/login
```

### 4.4 自定义路由（更精细的控制）

```yaml
spring:
  cloud:
    gateway:
      routes:
        - id: user-service
          uri: lb://ai-cs-user          # lb:// 表示从 Nacos 负载均衡
          predicates:
            - Path=/api/user/**         # 匹配路径
          filters:
            - StripPrefix=0             # 不剥离前缀

        - id: chat-service
          uri: lb://ai-cs-chat
          predicates:
            - Path=/api/chat/**
          filters:
            - name: RequestRateLimiter  # 限流
              args:
                redis-rate-limiter.replenishRate: 10
                redis-rate-limiter.burstCapacity: 20
```

### 4.5 网关过滤器（鉴权）

```java
// ai-cs-gateway/src/main/java/com/aics/gateway/filter/AuthGlobalFilter.java
@Component
public class AuthGlobalFilter implements GlobalFilter, Ordered {

    private static final Set<String> WHITE_LIST = Set.of(
        "/api/user/login",
        "/api/user/register"
    );

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        String path = exchange.getRequest().getPath().value();

        // 白名单放行
        if (WHITE_LIST.stream().anyMatch(path::startsWith)) {
            return chain.filter(exchange);
        }

        // 检查 Token
        String token = exchange.getRequest().getHeaders().getFirst("Authorization");
        if (token == null || !JwtUtil.validateToken(token.replace("Bearer ", ""))) {
            exchange.getResponse().setStatusCode(HttpStatus.UNAUTHORIZED);
            return exchange.getResponse().setComplete();
        }

        return chain.filter(exchange);
    }

    @Override
    public int getOrder() {
        return -1;  // 优先级最高
    }
}
```

---

## 五、服务间调用（OpenFeign）

### 5.1 两条路线：Gateway 转发与 Feign 直连

本项目有两条相互独立的调用路线，先分清它们，后面的路径和请求头才不容易看乱：

| 路线 | 发起方 | 是否经过 Gateway | 怎么找到目标 | 典型场景 |
|---|---|---|---|---|
| 路线 A：外部请求 | 浏览器 / 客户端 | 是 | Gateway `RouteLocator` + `lb://` + LoadBalancer | `POST :8080/api/order/create` |
| 路线 B：服务间调用 | 微服务 | 否 | OpenFeign + Spring Cloud LoadBalancer + Nacos | Order 调 Product 扣库存 |

```mermaid
flowchart LR
    B["浏览器 / 客户端"] -->|"A1 POST :8080/api/order/create"| GW["Gateway :8080<br/>AuthFilter + Route"]
    GW -->|"A2 lb://ai-cs-order"| GLB["Gateway LoadBalancer"]
    GLB -->|"A3 POST /order/create<br/>X-User-Id: 1001"| O["ai-cs-order :8087"]
    O -->|"B1 productClient.deductStock()"| F["ProductClient<br/>Feign JDK 动态代理"]
    F -->|"B2 服务名 ai-cs-product"| FLB["Spring Cloud LoadBalancer<br/>Feign 调用侧"]
    FLB -->|"B3 PUT /product/1/stock/deduct?quantity=2"| P["ai-cs-product :8088"]
    N["Nacos :8848"] -.->|"服务实例列表"| GLB
    N -.->|"服务实例列表"| FLB
```

> **关键结论**：Gateway 是系统入口的反向代理，负责把外部请求转发给某个微服务实例。OpenFeign 是业务进程内的声明式 HTTP 客户端，调用方直接连接目标实例。**Nacos 只负责服务注册和实例发现，不转发业务请求。**

### 5.2 路线 A：外部请求经 Gateway 转发

以 `POST http://localhost:8080/api/order/create` 为例：

```mermaid
sequenceDiagram
    autonumber
    participant C as 浏览器
    participant G as Gateway
    participant L as Gateway LoadBalancer
    participant N as Nacos
    participant O as ai-cs-order :8087

    C->>G: POST /api/order/create<br/>Authorization: Bearer ...
    Note over G: AuthFilter 全局过滤器<br/>校验 JWT 或 API Key<br/>删除伪造身份头并注入 X-User-Id / X-User-Name / X-User-Roles
    Note over G: RouteConfig 匹配 /api/order/**<br/>叠加 Redis 限流、CircuitBreaker、GET 重试
    G->>G: StripPrefix(1)<br/>/api/order/create → /order/create
    G->>L: lb://ai-cs-order
    L->>N: 读取 ai-cs-order 实例列表
    N-->>L: 可用实例
    L-->>G: 选择一个实例
    G->>O: POST /order/create<br/>X-User-Id: 1001
    Note over O: OrderController → OrderServiceImpl
    O-->>G: 200 JSON Result
    G-->>C: 200 JSON Result
```

三个关键动作：

1. **认证并改写请求头**：`AuthFilter` 的 `getOrder()` 是 `Ordered.HIGHEST_PRECEDENCE + 100`。校验通过后先删除客户端伪造的 `X-User-Id`、`X-User-Name`、`X-User-Roles`，再写入从 JWT / API Key 解析出的可信身份。
2. **匹配路由并改写路径**：`RouteConfig` 中 `Path=/api/order/**` 命中订单路由，`stripPrefix(1)` 去掉第一段 `api`，得到下游真实路径 `/order/create`。网关不会把 `/api` 前缀原样带给所有服务，少量路由会按控制器路径保留或 `rewritePath`，以 `RouteConfig` 为准。
3. **负载均衡到实例**：`uri("lb://ai-cs-order")` 中 `lb://` 表示“服务名”，不是普通域名。Gateway 自己的 LoadBalancer 从 Nacos 拿实例列表并选一个，最终请求地址变成 `http://<order实例IP>:8087/order/create`。

路由还叠加了 `Retry`、`CircuitBreaker`、`RequestRateLimiter`。其中重试只针对 `GET` 且状态码为 500/502，`POST /api/order/create` 不会在网关重试，避免重复下单。熔断后的降级目标是 `forward:/gateway-fallback`。

### 5.3 路线 B：OpenFeign 服务间调用流程

以 `OrderCreateTxService` 下单时调用 `ProductClient.deductStock(productId, quantity)` 为例：

```mermaid
sequenceDiagram
    autonumber
    participant O as OrderCreateTxService
    participant FP as ProductClient 代理
    participant LB as Spring Cloud LoadBalancer
    participant N as Nacos
    participant P as ai-cs-product :8088

    O->>FP: productClient.deductStock(1, 2)
    Note over FP: Spring MVC Contract 解析注解<br/>path="/product" + "/{id}/stock/deduct"<br/>生成 PUT /product/1/stock/deduct?quantity=2
    FP->>LB: 目标服务名 ai-cs-product
    LB->>N: 获取 ai-cs-product 实例列表（客户端有缓存）
    N-->>LB: 10.0.0.11:8088、10.0.0.12:8088
    LB->>LB: 默认 RoundRobin 选一个实例
    LB-->>FP: 选中实例
    FP->>P: PUT /product/1/stock/deduct?quantity=2<br/>Host: 10.0.0.11:8088
    Note over FP,P: 直连目标实例<br/>不经过 Gateway，也没有 /api 前缀
    P-->>FP: 200 JSON Result
    FP-->>O: Decoder 解码为 Result 对象
```

按执行顺序拆开看：

1. `@EnableFeignClients` 扫描 `@FeignClient`，为 `ProductClient` 注册 `FeignClientFactoryBean`。
2. `ProductClient` 没有实现类，Spring Cloud OpenFeign 用 JDK 动态代理生成 Bean。
3. 调用 `productClient.deductStock(1, 2)` 时，`SpringMvcContract` 读取注解，把参数填入模板，生成 HTTP 请求。
4. `FeignBlockingLoadBalancerClient` 把服务名 `ai-cs-product` 交给 Spring Cloud LoadBalancer。
5. LoadBalancer 通过 Nacos 服务发现取得实例列表，默认按轮询挑一个实例。
6. Feign 的 HTTP Client 直接向 `10.0.0.11:8088` 发请求。
7. `ProductController` 返回 `Result<Void>`，Feign Decoder 反序列化为客户端声明的返回类型。

### 5.4 Feign 接口与请求路径

项目中的真实客户端定义在 `ai-cs-order/src/main/java/com/aics/order/client/ProductClient.java`：

```java
@FeignClient(
    name = "ai-cs-product",
    contextId = "productClient",
    path = "/product",
    fallbackFactory = ProductClientFallbackFactory.class
)
public interface ProductClient {

    @PutMapping("/{id}/stock/deduct")
    Result<Void> deductStock(@PathVariable("id") Long id,
                             @RequestParam("quantity") int quantity);

    @GetMapping("/{id}")
    ProductRemoteDTO getProduct(@PathVariable("id") Long id);
}
```

订单服务中的调用方式：

```java
@Service
@RequiredArgsConstructor
public class OrderCreateTxService {

    private final ProductClient productClient;

    public OrderVO doCreateOrder(...) {
        for (CartItem item : cartItems) {
            productClient.deductStock(item.getProductId(), item.getQuantity());
        }
        // ...
    }
}
```

`@FeignClient` 几个属性的含义：

- `name = "ai-cs-product"`：Nacos 中注册的服务名。
- `contextId`：同一个服务有多个 Feign 客户端时隔离各自的 Feign 子上下文与配置。chat 调 `ai-cs-message` 就用了多个不同的 `contextId`。
- `path = "/product"`：类级路径前缀，和方法的 `@PutMapping("/{id}/stock/deduct")` 拼成最终路径。
- `fallbackFactory`：开启 Feign CircuitBreaker 时，失败后由降级工厂按方法语义返回结果或抛异常。

### 5.5 路径改写对照

| 场景 | 调用前 | 转发 / 拼装规则 | 目标服务收到 |
|---|---|---|---|
| Gateway → Order | `POST localhost:8080/api/order/create` | 匹配 `/api/order/**`，`stripPrefix(1)` | `POST http://<order实例>:8087/order/create` |
| Gateway → User | `POST localhost:8080/api/user/login` | 匹配 `/api/user/**`，`stripPrefix(1)` | `POST http://<user实例>:8081/user/login` |
| Gateway → Chat | `POST localhost:8080/api/chat/send` | 匹配 `/api/chat/**`，`stripPrefix(1)` | `POST http://<chat实例>:8083/chat/send` |
| Gateway → Agent | `POST localhost:8080/api/agent/chat` | 匹配后 `rewritePath` | `POST http://<chat实例>:8083/chat/agent` |
| Gateway → Message | `GET localhost:8080/api/message/...` | 匹配 `/api/message/**`，不去前缀 | `GET http://<message实例>:8085/api/message/...` |
| Feign：Order → Product | `productClient.deductStock(1, 2)` | `path="/product"` + `PUT /{id}/stock/deduct` | `PUT http://<product实例>:8088/product/1/stock/deduct?quantity=2` |
| Feign：Chat → Order | `orderFeignClient.listOrders(1001L)` | `GET /order/list`，请求头显式传入 `X-User-Id` | `GET http://<order实例>:8087/order/list` |

记住：**Gateway 的外部路径和 Feign 的内部路径是两套契约。** 写 Feign 接口时只需对齐目标 Controller 的真实映射，不需要在前面再加 Gateway 用的 `/api/...` 前缀。例如 `ProductController` 的类路径是 `/product`，`OrderController` 的类路径是 `/order`。

### 5.6 请求头、事务与容错的传递边界

- **`X-User-Id`**：由 Gateway 在校验 JWT 后写入。Feign 调用是一条新的 HTTP 请求，不会自动继承上一个请求的全部 Header，也不会自动读取 `ChatUserContext` 的 ThreadLocal。需要用户身份的 Feign 方法会显式声明 `@RequestHeader("X-User-Id") Long userId`，调用方从 `ChatUserContext.getUserId()` 取值传入，例如 `OrderFeignClient.getOrderDetail`、`OrderFeignClient.listOrders`、`AfterSaleFeignClient.apply`。
- **Seata XID**：订单创建处于 `@GlobalTransactional` 中时，Seata 的 `SeataFeignRequestInterceptor` 会自动把当前 XID 写入 `TX_XID` 请求头，传给 `ai-cs-product`。商品侧绑定 XID 后，库存扣减成为 AT 分支事务。
- **Feign 容错**：`ai-cs-order` 配置了 `spring.cloud.openfeign.circuitbreaker.enabled: true`。`ProductClient`、`PayClient` 使用 `fallbackFactory`，并且不同方法语义不同：扣库存失败直接抛 `BusinessException`，回补库存失败返回失败结果但不阻断关单。
- **两层负载均衡互不共用**：Gateway 使用自己的 LoadBalancer 配置（`aics.gateway.loadbalancer.algorithm`，默认 `round-robin`，可切 `least-connections`），Feign 调用使用各业务服务进程里的 Spring Cloud LoadBalancer（默认轮询）。两者都读取 Nacos 的实例列表，但路由策略彼此独立。
- **两层重试互不覆盖**：Gateway 的 `GET` 重试只作用于外部请求进入网关的那一跳。Order → Product 的 Feign 调用不经过 Gateway，不受网关 Retry 规则影响。

---

## 六、服务容错（Sentinel / Resilience4j）

### 6.1 为什么需要容错？

```
OrderService → ProductService（挂了！）
                    ↓
            如果没有容错：
            OrderService 一直等待 → 线程池耗尽 → OrderService 也挂了
                    ↓
            雪崩效应：所有服务都挂
```

### 6.2 解决方案

```java
// 降级：ProductService 挂了，返回默认值
@FeignClient(name = "ai-cs-product", fallback = ProductFallback.class)
public interface ProductFeignClient { ... }

@Component
public class ProductFallback implements ProductFeignClient {
    @Override
    public Result<ProductVO> getProduct(Long productId) {
        return Result.fail("商品服务暂时不可用");
    }
}
```

---

## 七、配置中心实战

### 7.1 Nacos 配置管理

```
Nacos 控制台 (http://localhost:8848/nacos)
├── 命名空间: aics
│   ├── DEFAULT_GROUP
│   │   ├── ai-cs-gateway.yml    ← 网关配置
│   │   ├── ai-cs-user.yml       ← 用户服务配置
│   │   ├── ai-cs-chat.yml       ← AI 对话配置
│   │   └── ai-cs-order.yml      ← 订单配置
│   └── SHARED_GROUP
│       └── common.yml           ← 公共配置（数据库连接等）
```

### 7.2 动态刷新

> **先分清：动态刷新 = 不用「重启」，不是不用「启动」。**
> 服务必须先启动、连着 Nacos；Nacos 里改的只是配置值，不是代码。

```mermaid
sequenceDiagram
    autonumber
    participant U as 你（Nacos 控制台）
    participant N as Nacos :8848
    participant A as ai-cs-chat（已启动）
    participant R as RefreshScope

    Note over A: 启动时按 spring.config.import 拉取 ai-cs-chat.yml<br/>并注册监听（长轮询 / gRPC）
    U->>N: 修改配置 → 发布
    N-->>A: 推送变更
    A->>A: ContextRefresher → 发布 RefreshEvent
    A->>R: 销毁 @RefreshScope 下的 Bean
    Note over R: 下次请求才重建 → @Value 重新注入新值
    A-->>U: GET /config 返回新 maxTokens
```

```java
@RestController
@RefreshScope  // 配置变更时重建这个 Bean（@Value 才会重新注入）
public class ConfigController {

    @Value("${ai.chat.max-tokens:2048}")
    private int maxTokens;  // Nacos 中修改后，不用重启就生效

    @GetMapping("/config")
    public Result<Map<String, Object>> getConfig() {
        return Result.success(Map.of("maxTokens", maxTokens));
    }
}
```

**能生效的四个前提**（少一个都不行）：

| 前提 | 不满足会怎样 |
|---|---|
| 服务已经启动，且引入了 `spring-cloud-starter-alibaba-nacos-config` | 没有运行中的进程，谈不上“热”更新 |
| `spring.config.import`（本项目写法）或 `spring.cloud.nacos.config` 配好地址、namespace、group | 启动时拉不到 Nacos 配置，也注册不了监听 |
| 改的是 Nacos 里对应 Data ID 的值（如 `ai-cs-chat.yml`，namespace `aics`） | 改本地 `application.yml` 或改错 Data ID 不会触发刷新 |
| `@Value` 的 Bean 要加 `@RefreshScope`；`@ConfigurationProperties` 则自动重绑 | 不加 `@RefreshScope` 的 `@Value` 永远是旧值 |

**它不能做什么**：改 Java 代码、加新类、改依赖版本仍然要重启/重新部署；
`static`、`final`、构造器里读一次的值刷新不了。

> ⚠️ **数据库连接配置不能靠动态刷新热改**：`spring.datasource.*` 虽然也会被
> `@ConfigurationProperties` 重绑，但 HikariCP 连接池是 Spring Boot 启动时建好的
> 单例 `DataSource` Bean，属性对象变了它也不会重建。本项目 `ai-cs-order.yml` 等
> Nacos 里的 `spring.datasource.url/username/password` 改完要**重启该服务**才生效；
> `ai-cs-user` 的 ShardingSphere 数据源、`ai-cs-chat` 的 `aics.nl2sql.*`
> （`Nl2SqlDataSourceConfig` 里 `new HikariDataSource()`）同理。真要热换数据源得
> 自定义 `@RefreshScope` 的 DataSource 并处理旧连接池关闭及 MyBatis/TxManager
> 等旧引用，代价大，实践上就是「改 Nacos → 滚动重启」。

**哪些可以这么玩**（先问一句：下次用到这个值时，代码还会从配置对象里 get 吗？）：

| 类型 | 本项目例子 | 结果 |
|---|---|---|
| 每次调用现读的 `@ConfigurationProperties` 标量 | `aics.rerank.*`（top-n / min-score / timeout-ms）等直接用 getter 读的配置 | ✅ 自动重绑，下一次调用即新值 |
| 需要按新配置重建的组件 | `aics.model-router.*`：`ModelRouterProperties` 是 `@RefreshScope`，`ChatModelRegistry` 监听 `RefreshScopeRefreshedEvent` 重建模型客户端 | ✅ 专门写过重建逻辑 |
| 启动时已建好的连接/资源 | `spring.datasource.*`、`spring.data.redis.*`、`rocketmq.*`、`spring.elasticsearch.uris`、`spring.ai.openai.*`（ChatModel）、连接池/线程池参数、MyBatis/ShardingSphere/Seata 配置 | ❌ 重启该服务 |
| `@Value` 且 Bean 没标 `@RefreshScope` | `aics.rag.recall-top-k`（`KnowledgeBaseService`） | ❌ 永远是旧值 |
| 代码结构 | `@Bean` 定义、Gateway 路由 DSL、`static final`、构造器里缓存的值 | ❌ 改代码 / 重启 |

> 一句话：能热的是「**配置值**」，不是「**配置建出来的对象**」。

**本项目真实落地**（上面的 `ConfigController` 是教学例子，项目里没有这个类）：
- `ai-cs-chat` 的 `ModelRouterProperties`：`@RefreshScope + @ConfigurationProperties("aics.model-router")`，
  `ChatModelRegistry` 监听 `RefreshScopeRefreshedEvent` 重建模型客户端；
- `ai-cs-gateway` 的 `RateLimitProperties`：纯 `@ConfigurationProperties` 自动重绑，Nacos 改限流阈值免重启；
- 更细的两种机制对比见 [03-Nacos注册与配置中心 §九](./03-Nacos注册与配置中心.md)。

---

## 八、动手练习

1. 启动 Nacos：`docker-compose up -d nacos`，访问 `http://localhost:8848/nacos`（账号 nacos/nacos）
2. 启动 Gateway + User 服务，观察 Nacos 控制台的"服务列表"
3. 通过网关访问：`curl http://localhost:8080/ai-cs-user/api/user/list`
4. 保持服务运行，在 Nacos 中修改配置，验证 `@RefreshScope` 是否生效（要重启才生效就说明没走动态刷新）

---

## 学习检查清单

- [ ] 理解微服务 vs 单体的优劣
- [ ] 理解 Nacos 注册发现的工作流程
- [ ] 理解 Gateway 的路由和过滤器机制
- [ ] 会用 Feign 进行服务间调用
- [ ] 理解负载均衡和容错降级
- [ ] 理解配置中心的动态刷新

---

## 下一步

→ [03-Nacos注册与配置中心](./03-Nacos注册与配置中心.md)
