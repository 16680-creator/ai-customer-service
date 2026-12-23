# 17-Spring MVC 请求全链路与参数校验：从零开始理解「一个请求的九站旅程」

> 前置阅读：
> - [02-Spring微服务/01-SpringBoot核心原理](01-SpringBoot核心原理.md)——第一节那张 5 行的"请求处理流程"，本篇把它展开成完整版本；
> - [02-Spring微服务/04-SpringCloudGateway网关](04-SpringCloudGateway网关.md)——请求进入微服务**之前**在网关经历的 WebFlux 过滤器链（与本篇的 Servlet 过滤链是两个体系）；
> - [02-Spring微服务/15-SpringAOP与声明式事务原理](15-SpringAOP与声明式事务原理.md)——本篇第三节要做"Filter vs Interceptor vs AOP"的三方对比；
> - [09-安全与设计模式/01-JWT鉴权与异常处理](../09-安全与设计模式/01-JWT鉴权与异常处理.md)——统一返回体与异常处理的使用层。
>
> 本篇回答三个问题：
> 1. 一个 HTTP 请求从 Tomcat 接住到返回 JSON，中间**经过了几站**？每站谁负责？
> 2. `@RequestHeader` / `@RequestParam` / `@PathVariable` / `@RequestBody` 到底是从哪里"取"数据的？
> 3. 校验失败时 `@Valid` 抛的异常，是怎么变成前端看到的 `{"code":400,"message":"数量至少为1"}` 的？

---

<!-- VISUAL:BEGIN ms-17-mvc -->
![图解：Spring MVC 请求九站旅程与 SSE 流式对话特殊链路](assets/images/17-mvc-nine-stations-sse.png)

> **🖼️ 一图看懂（对照图中模块阅读）**：把一个 HTTP 请求从进 Tomcat 到出 JSON（或转入 AI SSE 流式响应）拆成 9 个直观站点，并一张图厘清 Filter、Interceptor、AOP 三者执行坐标！

- **九站核心链路**：Tomcat → Filter 链 → `DispatcherServlet` → `HandlerMapping` 找路由 → `Interceptor.preHandle` → 参数解析与 `@Valid` 校验 → Controller 业务（进 AOP） → Jackson 写 JSON / `@RestControllerAdvice` 异常兜底 → `afterCompletion`。
- **三者执行嵌套顺序**：`Filter`（最外层 Servlet 规范，拿不到 Controller 注解）包裹 `HandlerInterceptor`（MVC 层，能拿 `HandlerMethod`）包裹 `AOP`（Spring Bean 方法层，能拿实参和返回值）！
- **AI SSE 流式特例**：`ChatController` 返回 `SseEmitter` / `Flux<ServerSentEvent>` 时，请求释放 Servlet 主线程进入异步流式通道，边算边推分帧数据直到 `[DONE]`！

> 💡 **核心记忆点**：参数校验统一用 DTO 字段上的 `@NotBlank`/`@Min` + Controller 形参上的 `@Valid`；校验失败自动抛 `MethodArgumentNotValidException`，直接由全局异常处理器收口！

<!-- VISUAL:END ms-17-mvc -->

---

## ⚡ 30 秒速记卡（先背这个，再往下看推导）

```text
① 同步 JSON 请求经过 Filter → DispatcherServlet → HandlerMapping → preHandle → 解参和校验 → Controller → 写 JSON → postHandle → afterCompletion
② 取数四口：@RequestHeader 头 / @RequestParam 查询串 / @PathVariable 路径 / @RequestBody 请求体
③ 校验失败发生在"进方法之前"——方法体一行都不会执行
④ 分工口诀：Filter 管进门(容器) / Interceptor 管接口(MVC) / AOP 管方法(Spring)——Filter 里的异常 @ControllerAdvice 接不住
⑤ 出问题先查"现象 → 出错的站"映射表（第五节），再翻日志
```

> 下面每一步推导都在解释这五条。读完再回来默写一遍，能全对就算过关。

---

## 一、先看全景：请求的九站旅程

用项目里"加入购物车"这个真实接口做主线：`POST /cart/add`（经网关转发到 `ai-cs-order`）。

```text
浏览器/前端
   │  POST /cart/add   Body: {"productId":1001,"quantity":2}   Header: Authorization / X-User-Id
   ▼
┌─ [网关 ai-cs-gateway] AuthFilter（WebFlux GlobalFilter，另一条链，见 02-04）──────────┐
│   校验 JWT → 清洗伪造头 → 透传 X-User-Id / X-User-Name / X-User-Roles                │
└────────────────────────────────────────────────────────────────────────────────────┘
   │  转发到 ai-cs-order:8087
   ▼
【站1】Tomcat 线程池接住连接（一个请求 = 一条 Tomcat 工作线程）
   ▼
【站2】Filter 链（Servlet 规范最外层，另见 user 服务的 HeaderAuthenticationFilter）
   ▼
【站3】DispatcherServlet（前端控制器，总调度）
   ▼
【站4】HandlerMapping 查表：/cart/add → CartController#addToCart(...)
   ├── 匹配到的 HandlerInterceptor 依次执行 preHandle，全部放行才继续
   ▼
【站5】HandlerAdapter 调参：把 HTTP 数据"翻译"成方法参数（@RequestHeader/@RequestBody…）
   ├──【站6】参数校验：@Valid 触发，失败直接抛异常（方法体还没执行）
   ▼
【站7】Controller 方法执行 → Service → Mapper
   ▼
【站8】返回值处理：Result 对象 → HttpMessageConverter（Jackson）→ JSON → postHandle

【站9】异常分支（如站6校验失败）→ HandlerExceptionResolver → 匹配的 @ExceptionHandler

同步请求收尾时，已放行的拦截器逆序执行 afterCompletion，随后返回外层 Filter。
```

**先记这句总纲**：

> **Filter 在门口（不管你是谁）；DispatcherServlet 是总台；HandlerMapping 查号；HandlerAdapter 带着翻译干活；
> 参数校验发生在"进入方法之前"；异常有统一出口。**

### 详细流程图（含三层边界、异常分支、拦截短路与 SSE 异步特例）

```mermaid
flowchart TD
    Client["浏览器 / 前端<br/>POST /cart/add（Header: Authorization, Body: JSON）"]
    Gateway["网关 ai-cs-gateway · AuthFilter（WebFlux GlobalFilter）<br/>校验 JWT → 清洗伪造头 → 透传 X-User-Id / X-User-Roles → 转发 ai-cs-order:8087"]

    Client --> Gateway

    subgraph ServletLayer["Servlet 容器层（异常不进 @RestControllerAdvice）"]
        S1["【站1】Tomcat 工作线程池<br/>1 请求 = 1 工作线程（ThreadLocal 以线程为边界）"]
        S2["【站2】Filter 链 · HeaderAuthenticationFilter<br/>读 X-User-Id / Roles → 写 SecurityContextHolder → chain.doFilter()"]
        FilterErr["Filter 异常 / 401 & 403 拦截<br/>Security EntryPoint / AccessDeniedHandler 自写响应（不进 MVC 异常链）"]

        subgraph MVCLayer["Spring MVC 核心层（DispatcherServlet.doDispatch 内部）"]
            S3["【站3】DispatcherServlet（前端控制器 · 总调度）"]
            S4["【站4】HandlerMapping 查表 + Interceptor.preHandle<br/>POST /cart/add → CartController#addToCart<br/>匹配拦截器（如 TraceInterceptor）顺序执行 preHandle"]
            S4Reject["路由未命中 / preHandle 返回 false<br/>• 无路由默认容器 404（开开关才抛 NoHandlerFound）<br/>• 方法错抛 405<br/>• preHandle=false 短路，仅前序已放行拦截器执行 afterCompletion"]
            S5["【站5】HandlerAdapter 参数绑定（四取数口 + ConversionService）<br/>@RequestHeader / @RequestParam / @PathVariable / @RequestBody（Jackson）"]
            S6["【站6】参数校验（@Valid / @Validated · 进方法前执行）<br/>DTO 注解 @NotNull / @Min / @Max 或类级 @Validated"]

            subgraph AOPLayer["Spring Bean 方法层（AOP 代理包裹）"]
                S7["【站7】Spring AOP（如 IdempotentAspect）→ Controller → Service → Mapper"]
                SSE["特例：SSE 流式对话（ChatController#chatStreamSse）<br/>快速返回 SseEmitter → 立即释放 Tomcat 线程 → 跳过本次 post/after<br/>后台 LLM Flux 持续 emitter.send() → 完成后二次 ASYNC 分派"]
            end

            S8["【站8】正常出口：HttpMessageConverter（Jackson）→ JSON<br/>随后已放行拦截器逆序执行 postHandle"]
            S9["【站9】异常出口：HandlerExceptionResolver → @RestControllerAdvice<br/>GlobalExceptionHandler 统一输出 Result.fail<br/>BusinessException(200) / 三类校验异常 & 缺参(400) / 405 / 兜底 Exception(500)"]
            After["MVC 收尾：仅 preHandle 返回 true 的拦截器逆序执行 afterCompletion<br/>上报 Trace、清理 MDC/ThreadLocal（注意：异常被消化后 ex 可能为 null）"]
        end

        Exit["容器回程：Filter finally 执行 SecurityContextHolder.clearContext()<br/>归还 Tomcat 线程 → HTTP 响应经网关返回前端"]
    end

    Gateway --> S1
    S1 --> S2
    S2 -. "鉴权失败 / Filter 抛异常" .-> FilterErr
    S2 --> S3
    S3 --> S4
    S4 -. "404 / 405 / preHandle=false" .-> S4Reject
    S4Reject -. "405 或开开关的 404" .-> S9
    S4Reject -. "preHandle=false" .-> After
    S4 --> S5
    S5 -. "缺参(400) / 类型不匹配(500)" .-> S9
    S5 --> S6
    S6 -. "校验失败（方法体一行不执行）<br/>MethodArgumentNotValid / Bind / ConstraintViolation" .-> S9
    S6 --> S7
    S7 -. "返回 SseEmitter" .-> SSE
    S7 -. "抛 BusinessException / 系统异常" .-> S9
    S7 --> S8
    S8 --> After
    S9 --> After
    SSE -. "二次 ASYNC 完成" .-> After
    After --> Exit
```

---

## 二、逐站详解（全部对照项目代码）

### 2.1 站1：Tomcat 接连接

各服务都是"内置 Tomcat"的 Spring Boot 应用，`server.port: 8087`（order）。
一个请求进来，Tomcat 从**工作线程池**取一条线程跑后续所有逻辑——所以：

- 业务代码里做"阻塞操作"（调 LLM、查慢 SQL）会**占住这条线程**；
- `ThreadLocal`（事务连接、trace 上下文、SecurityContext）都以"这条线程"为边界，**线程复用要记得清理**（后面 `HeaderAuthenticationFilter` 的 `finally` 就是干这个的）。

> 对比知识：`ai-cs-chat` 的 SSE 接口一条连接能挂很久，靠的正是"把 Tomcat 线程还回去、结果异步推送"（见第四节）。

### 2.2 站2：Filter 链——最外层，和 Spring MVC 无关

**Servlet 规范的东西**（不是 Spring 发明的），可以拿到 `request/response`，但**不知道"最终会执行哪个方法"**。

项目里全仓唯一的 Filter（grep `extends OncePerRequestFilter` 仅 1 处）：

```java
// ai-cs-user/src/main/java/com/aics/user/security/HeaderAuthenticationFilter.java:25-56（节选）
@Component
public class HeaderAuthenticationFilter extends OncePerRequestFilter {   // ← "一个请求只跑一次"

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String userId = request.getHeader("X-User-Id");        // ① 读网关透传的可信头
        if (userId != null && !userId.isBlank()) {
            String roles = request.getHeader("X-User-Roles");
            List<SimpleGrantedAuthority> authorities = ...;    // ② "ADMIN" → "ROLE_ADMIN"
            UsernamePasswordAuthenticationToken authentication =
                    new UsernamePasswordAuthenticationToken(userId, null, authorities);
            SecurityContextHolder.getContext().setAuthentication(authentication);  // ③ 放入 ThreadLocal
        }
        try {
            filterChain.doFilter(request, response);           // ④ 放行给后面的链
        } finally {
            SecurityContextHolder.clearContext();              // ⑤ 必须清理：线程池复用防身份串线
        }
    }
}
```

**四个学习点**：

| 点 | 说明 |
|---|---|
| `OncePerRequestFilter` | 同一请求即使被 forward/include 多次，也只执行一次（普通 Filter 可能跑多次） |
| **它不校验 JWT** | 认证在网关（`ai-cs-gateway` 的 `AuthFilter`）；服务端只信"网关清洗过的头"——**认证与授权分离**（见 [09-03](../09-安全与设计模式/03-SpringSecurity微服务两层安全模型.md)） |
| 放入 `SecurityContextHolder` | 底层也是 ThreadLocal，所以 `@PreAuthorize` 能读到当前用户 |
| `finally` 清理 | 防"下一条复用这条线程的请求"意外带着上一个人的身份 |

它如何接入 Security 过滤链（**顺序**很重要，必须排在用户名密码认证过滤器前面）：

```java
// ai-cs-user/src/main/java/com/aics/user/security/UserSecurityConfig.java:43
.addFilterBefore(headerAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)
```

### 2.3 站3：DispatcherServlet——"前端控制器"模式

所有请求都先到它，然后它**自己从不处理业务**，只做调度：

```text
DispatcherServlet.doDispatch() 的白话版：
  1. HandlerMapping 返回 HandlerExecutionChain，里面有目标 handler 和匹配的拦截器。
  2. 按顺序执行 preHandle。遇到 false 就结束本次分派，具体回调见 §3.2。
  3. 选择 HandlerAdapter。注解控制器通常使用 RequestMappingHandlerAdapter。
  4. handle() 解析参数、校验、调用 Controller、处理返回值（例如写 JSON）。
  5. 同步处理正常返回后，逆序调用 postHandle。
  6. 若前面抛出异常，交给 HandlerExceptionResolver 尝试处理。若有视图则渲染。
  7. 逆序调用已放行拦截器的 afterCompletion。异步分派单独看第四节。
```

> **为什么要有"前端控制器"这个设计**（面试可能问）：把"公共的调度逻辑"集中一处，避免每个 Servlet 重复写路由、参数解析、异常处理——本质仍是**横切逻辑集中化**的思想（和 AOP 同源）。

### 2.4 站4：HandlerMapping——URL 到方法的映射表

映射关系由注解声明：

```java
// ai-cs-order/src/main/java/com/aics/order/controller/CartController.java:28-47
@RestController                      // 组合注解：@Controller + @ResponseBody
@RequestMapping("/cart")             // 类级前缀
public class CartController {

    @PostMapping("/add")             // 方法级路径 → 完整路径 POST /cart/add
    public Result<CartVO> addToCart(@RequestHeader("X-User-Id") Long userId,
                                    @Valid @RequestBody CartAddDTO dto) {
        return Result.success("已加入购物车", cartService.addToCart(userId, dto.getProductId(), dto.getQuantity()));
    }
}
```

启动时，`RequestMappingHandlerMapping` 会扫描所有 `@RequestMapping` 方法，建立"**路径+方法 → 处理器方法**"的注册表（URL → 方法，不是 URL → 类）。
请求进来后按最精确匹配（Ant 风格/路径变量都能参与匹配）。

> 跨服务视角：网关路由 `/cart/**` → `lb://ai-cs-order`（路由规则见 `ai-cs-gateway` 配置与 [02-04](04-SpringCloudGateway网关.md)）。
> 网关只改"目的地"，**不改路径**，所以服务端声明的还是 `/cart/add`。

### 2.5 站5：参数绑定——四个"取数口"（重点）

HTTP 里的数据位置不同，Spring 用不同注解"对口取数"。这张表建议背：

| 注解 | 数据来自 | 项目实例 | 备注 |
|---|---|---|---|
| `@RequestHeader("X-User-Id")` | **请求头** | `CartController:40,46` | 网关透传身份的标准姿势 |
| `@RequestParam("sessionId")` | **URL 查询串** `?sessionId=x` | `ChatController:168`（SSE 接口） | `required=false` / `defaultValue="false"` 可配 |
| `@PathVariable("cartItemId")` | **路径占位符** `/cart/{cartItemId}` | `CartController:59-61` | RESTful 风格 |
| `@RequestBody` | **请求体 JSON** | `CartController:47` `CartAddDTO` | 由 Jackson 反序列化；`produces/consumes` 控制格式 |

**类型转换是自动的**：URL 上的一切天生是字符串，Spring 用 `ConversionService` 转成 `Long` / `Integer` / `BigDecimal` / `boolean` / `LocalDateTime`……
转不动就抛 `MethodArgumentTypeMismatchException`——**注意：本项目的 `GlobalExceptionHandler` 没有专门处理它**（它不是 `IllegalArgumentException` 的子类），会落入兜底 handler 变成 500"系统内部错误"。想统一成 400，补一个 `@ExceptionHandler(MethodArgumentTypeMismatchException.class)` 即可（完整对照见第五节的排查映射表）。

```java
// ChatController 展示了"可选参数 + 默认值"的写法
@PostMapping(value = "/stream/sse", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
public SseEmitter chatStreamSse(@RequestParam("sessionId") @NotBlank(message = "会话ID不能为空") String sessionId,
                                @RequestParam("message") @NotBlank String message,
                                @RequestParam(value = "knowledgeBase", required = false) String knowledgeBase,
                                @RequestParam(value = "hybrid", defaultValue = "false") boolean hybrid,
                                @RequestParam(value = "rewrite", defaultValue = "false") boolean rewrite) { ... }
```

> **易错点**：`@RequestParam` 不写名字时靠**参数名**绑定，而参数名要编译期 `-parameters` 才有。
> 本仓根 POM 已开启 `maven.compiler.parameters`（见 [02-Spring微服务/14 第 5.1 节](14-分布式幂等设计.md)）——
> 同一件事同时救了 SpEL 和参数绑定，面试可以当"一处配置两处受益"的例子讲。

### 2.6 站6：参数校验——`@Valid` 的完整链路

**校验声明在 DTO 上**（`jakarta.validation` 注解）：

```java
// ai-cs-order/src/main/java/com/aics/order/dto/CartAddDTO.java:14-28
@Data
@Schema(description = "加入购物车请求")
public class CartAddDTO implements Serializable {
    @NotNull(message = "商品ID不能为空")
    private Long productId;

    @NotNull(message = "数量不能为空")
    @Min(value = 1, message = "数量至少为1")
    @Max(value = 99, message = "单次最多购买99件")
    private Integer quantity;
}
```

**触发校验的是方法参数上的 `@Valid`**：

```java
public Result<CartVO> addToCart(@RequestHeader("X-User-Id") Long userId,
                                @Valid @RequestBody CartAddDTO dto) { ... }
```

校验失败会发生什么（**关键：方法体一行都不会执行**）：

```text
@Valid 校验不通过
   → 抛 MethodArgumentNotValidException（@RequestBody 场景的标准异常）
   → DispatcherServlet 捕获，交给 HandlerExceptionResolver
   → @RestControllerAdvice（GlobalExceptionHandler）里命中对应 @ExceptionHandler
   → 返回 Result.fail(400, "数量至少为1; 商品ID不能为空")   ← message 直接来自 DTO 注解
```

**三种校验异常别搞混**（面试高频）：

| 场景 | 抛出的异常 | 项目处理位置 |
|---|---|---|
| `@Valid @RequestBody DTO` 校验失败 | `MethodArgumentNotValidException` | `GlobalExceptionHandler:42-50` |
| 非 JSON 的**对象绑定**（表单/查询参数绑定到对象） | `BindException` | `GlobalExceptionHandler:55-63` |
| **方法级** `@Validated` + 参数上 `@NotBlank`（如 `ChatController` 的 SSE 参数） | `ConstraintViolationException` | `GlobalExceptionHandler:68-76` |

> **`@Valid` 与 `@Validated` 的区别（面试常考）**：
> - `@Valid` 是 **Jakarta 标准**注解，主要负责对象校验和级联校验。它本身不支持校验分组。
> - `@Validated` 是 **Spring** 的注解，提供校验分组能力。放在 `@RequestBody` 参数上可以选择分组，例如 `@Validated(UserValidationGroups.Create.class)`。嵌套对象是否继续校验，仍取决于嵌套字段上有没有 `@Valid`。
> - 方法参数上的 `@NotBlank`、`@Min` 这类**直接约束**属于方法级校验。项目在 Controller 类上放 `@Validated`，交给 Spring 的方法校验代理处理，所以当前会得到 `ConstraintViolationException`。
> - Spring Framework 6.1+ 的 MVC 还内置了控制器方法校验。去掉类级 `@Validated` 后，MVC 可以直接处理方法参数约束，通常抛 `HandlerMethodValidationException`。项目当前保留类级 `@Validated`，因而沿用代理路径和项目已有的 `ConstraintViolationException` 处理器。

项目里两种都有：DTO 请求体通常写 `@Valid`，用户注册和更新用参数级 `@Validated(Create/Update.class)` 选择分组，`ChatController:53`、`UserController:23`、`SearchController:25` 等类级 `@Validated` 用于方法参数约束。

### 2.7 站7-8：Controller 执行与返回值序列化

```java
@RestController   // = @Controller + @ResponseBody
```

- `@Controller`：声明"我是一个处理器"；
- `@ResponseBody`：**返回值不当作页面名去渲染**，而是交给 `HttpMessageConverter` 写进响应体。

对象 → JSON 由 Jackson 完成（项目统一用 `Result<T>` 包裹）：

```java
public Result<CartVO> getCartList(@RequestHeader("X-User-Id") Long userId) {
    return Result.success(cartService.getCartList(userId));
}
// 响应：{"code":200,"message":"操作成功","data":{...},"timestamp":1758...}
```

**统一返回体的价值**（对照 [09-01](../09-安全与设计模式/01-JWT鉴权与异常处理.md)）：前端只需判断 `code`；无论成功、业务失败还是参数错，**HTTP 结构永远一致**。

### 2.8 站9：异常出口——`@RestControllerAdvice`

```java
// ai-cs-common/src/main/java/com/aics/common/exception/GlobalExceptionHandler.java:25-26
@RestControllerAdvice      // = @ControllerAdvice + @ResponseBody：给所有 Controller 当"兜底出口"
public class GlobalExceptionHandler {

    @ExceptionHandler(BusinessException.class)
    public Result<Void> handleBusinessException(BusinessException e, HttpServletRequest request) { ... }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)      // 同时把 HTTP 状态码置为 400
    public Result<Void> handleMethodArgumentNotValidException(...) { ... }

    @ExceptionHandler(Exception.class)            // 兜底：任何未捕获异常 → 500"系统内部错误"
    @ResponseStatus(HttpStatus.INTERNAL_SERVER_ERROR)
    public Result<Void> handleException(Exception e, HttpServletRequest request) {
        log.error("系统异常 [{}] {}", request.getMethod(), request.getRequestURI(), e);  // 日志记全栈
        return Result.fail(ResultCode.INTERNAL_ERROR);   // 前端只看到"系统内部错误"，不暴露细节
    }
}
```

**异常 → 响应 对照表（全部来自该文件）**：

| 异常 | HTTP 状态 | 返回 message |
|---|---|---|
| `BusinessException` | 200（业务错误靠 code 区分，不置 4xx） | 业务自定义 |
| `MethodArgumentNotValidException` | 400 | 各字段 message 拼接 |
| `BindException` | 400 | 同上 |
| `ConstraintViolationException` | 400 | 同上 |
| `MissingServletRequestParameterException` | 400 | "缺少请求参数: xxx" |
| `HttpRequestMethodNotSupportedException` | 405 | 请求方法不允许 |
| `NoHandlerFoundException` | 404 | 资源不存在 |
| `IllegalArgumentException` | 400 | 原始消息 |
| `Exception`（兜底） | 500 | "系统内部错误"（**详情只进日志**） |

> **两个"书上不写但线上必须知道"的点**：
> ① `NoHandlerFoundException`（404 想走异常链）需要在配置里打开：默认 Spring Boot 的 404 由容器直接处理、**不进** `@ControllerAdvice`。开关是 `spring.mvc.throw-exception-if-no-handler-found=true`，且要关掉静态资源默认处理（否则静态资源兜底会先接住）。本项目在 `GlobalExceptionHandler` 里写了这个 handler，属于"预留能力"。
> ② 兜底 `Exception` handler **一定不能把堆栈返回给前端**（信息泄露），项目做法：日志 `log.error` 全栈 + 响应只给固定文案。

---

## 三、Filter vs Interceptor vs AOP：三方对比（面试必考）

这里的 **Interceptor 指 Spring MVC 的 `HandlerInterceptor` 接口**。它最有用的时机是 **MVC 已找到目标方法，但还没把 HTTP 请求解析成 Java 实参**。例如，想知道一次参数校验失败的请求原本会调用哪个 Controller 方法，可以在 `preHandle` 里记录。

| 维度 | Servlet Filter | HandlerInterceptor | Spring AOP |
|---|---|---|---|
| 拦截对象 | 匹配 Servlet 过滤器映射的请求 | MVC 选中的 handler，可按路径筛选 | 命中切点且经过代理的 Bean 方法，定时任务调用也能触发 |
| 何时放行 | 调 `chain.doFilter(request, response)` | `preHandle` 返回 `true` | `@Around` 中调 `proceed()` |
| 能拿到什么 | 请求和响应，进入 MVC 前尚未选定目标方法 | 请求、响应和 `handler`，可读目标方法及注解 | 方法、已解析的实参、返回值或异常 |
| 如何传递或更改数据 | 可包装请求、响应再传入过滤链 | 可用 `request.setAttribute` 传值，此时还没有 Controller 实参数组 | 环绕通知可调用 `proceed(newArgs)` 或调整返回值 |
| 怎么接入 | Servlet 注册、`FilterRegistrationBean` 或 Security 过滤链 | `WebMvcConfigurer#addInterceptors` | 将切面注册为 Bean，配置切点并启用代理 |
| 项目例子 | user 的 `HeaderAuthenticationFilter` 设置身份 | chat 的 `TraceInterceptor` 记录调用链 | common 的 `IdempotentAspect` 拦截标有 `@Idempotent` 的方法，业务接入情况见 [第 14 篇](14-分布式幂等设计.md) |

下面用一次**同步 JSON 请求**表示相对顺序。表中示例来自不同模块，图里的 AOP 假设命中了 Controller 方法。

```text
Filter.doFilter 进入
  └─ chain.doFilter → DispatcherServlet
       ├─ HandlerMapping 找到 handler 和拦截器链
       ├─ preHandle → 放行
       ├─ HandlerAdapter 解析参数、校验
       │    ├─ AOP 进入 → Controller 方法 → AOP 返回
       │    └─ HttpMessageConverter 写 JSON
       ├─ postHandle
       └─ afterCompletion
返回 Filter，在 finally 中做清理
```

### 3.1 哪些异常能交给 `@RestControllerAdvice`？

| 发生位置 | MVC 的处理方式 |
|---|---|
| `preHandle` 或 `postHandle` 抛异常，参数绑定、Controller 或同步调用的 Service / AOP 抛异常 | `DispatcherServlet` 交给 `HandlerExceptionResolver` 尝试解析，匹配的 `@ExceptionHandler` 有机会处理。响应已经提交时，可能无法改写响应体 |
| `preHandle` 返回 `false` | 正常中止，没有异常可供解析。拦截器要自行设置状态码并按需写响应，否则客户端可能收到空的 HTTP 200 |
| `afterCompletion` 自身抛异常 | MVC 记录日志并继续其他清理回调，不再交给全局异常处理器 |
| Filter 自身在 MVC 外抛异常 | 默认不会进入 MVC 异常解析链，由过滤链或容器处理 |

### 3.2 HandlerInterceptor 的三个回调，谁先执行？

`HandlerMapping` 把目标处理器和匹配的拦截器放进 `HandlerExecutionChain`。`DispatcherServlet` 调用这条链。三个方法都有默认实现，可以按需覆写。

| 回调 | 同步请求中的时机 | 常见用途与边界 |
|---|---|---|
| `preHandle(request, response, handler)` | 路由已匹配，参数解析和 `@Valid` 校验还没开始 | 默认返回 `true`。可记录开始时间、读取方法注解。返回 `false` 时，后续拦截器和 Controller 都不执行 |
| `postHandle(request, response, handler, modelAndView)` | `HandlerAdapter.handle()` 正常返回后，视图渲染前 | 可补充页面模型。`@ResponseBody` 接口此时通常已写出响应，`modelAndView` 通常为 `null`。统一处理 JSON 返回对象可用 `ResponseBodyAdvice` |
| `afterCompletion(request, response, handler, ex)` | 本次分派结束时，包含视图渲染或异常处理之后 | 用于计时和清理。只有本次 `preHandle` 成功返回 `true` 的拦截器才有资格执行 |

**举例**　同一路径上有 A、B 两个拦截器，按 `.order(0)`、`.order(1)` 排序。下表中 `pre`、`post`、`after` 分别代表上面三个回调。

| 情况 | 执行顺序 |
|---|---|
| 正常返回 | `A.pre → B.pre → Controller → B.post → A.post → B.after → A.after` |
| A 放行，B 返回 `false` | `A.pre → B.pre → A.after`，B 自己没有 `after` |
| A 放行，B 的 `preHandle` 抛异常 | `A.pre → B.pre → MVC 尝试处理异常 → A.after` |
| 都放行，`@Valid` 校验失败 | `A.pre → B.pre → 校验失败 → MVC 尝试处理异常 → B.after → A.after`，Controller 方法体未执行 |
| 都放行，Controller 抛异常 | `A.pre → B.pre → Controller 抛异常 → MVC 尝试处理异常 → B.after → A.after`，跳过 `postHandle` |

为什么 B 拒绝时只有 A 清理？`HandlerExecutionChain.applyPreHandle` 在每个拦截器返回 `true` 后才更新 `interceptorIndex`。B 拒绝时，索引还指向 A。`triggerAfterCompletion` 从这个索引倒着调用。**如果 B 在拒绝或抛异常之前已经设置了 `ThreadLocal`，B 要在退出前自行清理。**

另一个面试追问是 `ex == null` 能否证明业务成功。异常经 `@ExceptionHandler` 处理后，`afterCompletion` 收到的 `ex` 也可能是 `null`。例如，参数校验失败被转成 HTTP 400，两个 `afterCompletion` 仍可收到 `null`。排查时还要结合 HTTP 状态码和业务结果。

### 3.3 写一个能看见执行顺序的拦截器

下面是教学示例。它只给 `/demo/**` 下的同步接口计时，要求请求携带 `X-Request-Id`。开始时间存在当前请求上，避免并发请求覆盖同一个拦截器实例的字段。

```java
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.ModelAndView;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

class TimingInterceptor implements HandlerInterceptor {
    private static final String START = TimingInterceptor.class.getName() + ".start";

    @Override
    public boolean preHandle(HttpServletRequest req, HttpServletResponse res, Object handler) {
        // 静态资源等处理器也可能匹配路径，先判断类型
        if (!(handler instanceof HandlerMethod method)) return true;
        String id = req.getHeader("X-Request-Id");
        if (id == null || id.isBlank()) {
            res.setStatus(HttpServletResponse.SC_BAD_REQUEST);
            return false;  // 本拦截器不会再收到 afterCompletion
        }
        req.setAttribute(START, System.nanoTime());
        System.out.printf("preHandle %s#%s%n", method.getBeanType().getSimpleName(),
                method.getMethod().getName());
        return true;
    }

    @Override
    public void postHandle(HttpServletRequest req, HttpServletResponse res,
                           Object handler, ModelAndView modelAndView) {
        if (!(handler instanceof HandlerMethod)) return;
        System.out.println("postHandle");
        if (modelAndView != null) modelAndView.addObject("requestId", req.getHeader("X-Request-Id"));
    }

    @Override
    public void afterCompletion(HttpServletRequest req, HttpServletResponse res,
                                Object handler, Exception ex) {
        if (req.getAttribute(START) instanceof Long start) {
            System.out.printf("afterCompletion HTTP %d, %d ms%n",
                    res.getStatus(), (System.nanoTime() - start) / 1_000_000);
        }
    }
}

@Configuration(proxyBeanMethods = false)
class DemoWebConfig implements WebMvcConfigurer {
    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new TimingInterceptor())
                .addPathPatterns("/demo/**")
                .excludePathPatterns("/demo/health")
                .order(0);
    }
}
```

`handler` 的声明类型是 `Object`。遇到 `HandlerMethod` 时，可以用 `method.getMethodAnnotation(某注解.class)` 读取方法注解。给拦截器类加 `@Component` 只会注册 Bean，还需要将它加入 MVC 拦截器链。已有 Bean 时，在配置类中用构造器注入并传给 `addInterceptor` 即可。

假设 `/demo/orders` 已映射到同步 Controller。带上 `X-Request-Id` 并成功返回时，控制台依次打印 `preHandle → postHandle → afterCompletion`。去掉请求头时，示例直接返回 HTTP 400，三个打印语句都不会执行。访问 `/demo/health` 则完全跳过这个拦截器。

### 3.4 项目实战 · 跟一次 `POST /chat/send`

1. **注册**　[ObservabilityWebConfig.java 第 34–38 行](../../ai-cs-chat/src/main/java/com/aics/chat/config/ObservabilityWebConfig.java#L34-L38) 用 `registry.addInterceptor(new TraceInterceptor(...)).addPathPatterns("/chat/**", "/agent/**")` 注册。`POST /chat/send` 和 `POST /chat/agent/confirm` 都命中 `/chat/**`。
2. **开始追踪**　[TraceInterceptor.java 第 32–58 行](../../ai-cs-chat/src/main/java/com/aics/chat/observability/TraceInterceptor.java#L32-L58) 读取 `X-User-Id`、`sessionId`（缺失时尝试 `sessionKey`），按 URI 判断场景，调用 `TraceContextHolder.begin`。未命中采样也返回 `true`，业务照常执行。
3. **执行接口**　[ChatController.chat](../../ai-cs-chat/src/main/java/com/aics/chat/controller/ChatController.java#L78-L91) 要求 `message` 参数。如果请求缺少它，`preHandle` 已运行，MVC 在解析参数时就会报错，`chat()` 方法体不会执行。正常返回 JSON 时，这个拦截器也无需修改视图，所以沿用默认的空 `postHandle`。
4. **结束追踪**　[TraceInterceptor.java 第 62–84 行](../../ai-cs-chat/src/main/java/com/aics/chat/observability/TraceInterceptor.java#L62-L84) 有上下文才上报。它在 `ex != null` 或 HTTP 状态码 ≥ 500 时标记失败，调用 `TraceRecorder.record`，在 `finally` 清理当前线程的 `ThreadLocal` 和 MDC。单凭 HTTP 400 不会触发这里的失败标记。

可对照 [TraceInterceptorTest](../../ai-cs-chat/src/test/java/com/aics/chat/observability/TraceInterceptorTest.java#L35-L78) 看正常采样、异常和零采样。该测试直接调用拦截器方法，验证 MVC 的注册和执行顺序还需要经过 `DispatcherServlet`。

---

## 四、SSE：一条"不走寻常路"的请求

AI 客服的流式对话（`ai-cs-chat`）用的是 **SSE（Server-Sent Events）**，它的返回值和普通接口完全不同：

```java
// ai-cs-chat/src/main/java/com/aics/chat/controller/ChatController.java:167-172
@PostMapping(value = "/stream/sse", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
public SseEmitter chatStreamSse(@RequestParam("sessionId") @NotBlank(message = "会话ID不能为空") String sessionId,
                                @RequestParam("message") @NotBlank(message = "消息内容不能为空") String message,
                                @RequestParam(value = "knowledgeBase", required = false) String knowledgeBase,
                                ...) { ... }
```

**时序上与普通请求的差异**：

```text
普通请求：Tomcat 线程 ──► 方法返回 Result ──► 序列化 JSON ──► 响应结束，线程归还
SSE 请求：Tomcat 线程 ──► 方法返回 SseEmitter（"预约单"）──► ★线程立即归还线程池★
                                     │
                                     └── 后台（LLM 的 Flux 流）：每来一个 token，
                                         emitter.send(data) 推送一次，保持连接不断开，
                                         直到 emitter.complete() 才真正结束
```

由此推出三个"必须知道"：

1. **SSE 接口的业务方法要"快速返回 emitter"**，不能在里面阻塞等 LLM 全部生成完；
2. **线程切换时要传递上下文**。项目的部分异步调用通过 `TraceContextHolder.capture()/restore()` 显式传播，见 [LLM 可观测性](../05-AI集成/01-SpringAI框架集成/05-LLM可观测性评估与成本治理实现文档.md)。
3. **一个 HTTP 请求可能进入 MVC 两次**。以 `POST /chat/stream/sse` 正常完成并重新分派为例，两个阶段的回调如下。

```text
首次 REQUEST    preHandle → Controller 返回 SseEmitter → 启动异步处理
                → afterConcurrentHandlingStarted（仅 AsyncHandlerInterceptor）
                → 释放原线程，本次跳过 postHandle 和 afterCompletion

完成后 ASYNC    preHandle 再次执行 → MVC 处理异步结果（不重新调用业务方法）
                → 正常返回时 postHandle → afterCompletion
```

**项目边界**　当前 `TraceInterceptor` 实现的是普通 `HandlerInterceptor`。每次进入 `preHandle` 都尝试开始采样，重新分派时可能生成新的 trace。结束线程上的 `clear()` 也无法清理另一条线程的 `ThreadLocal`。若要跟踪整段 SSE，可把首次采样结果保存在请求属性中，在 `ASYNC` 分派时恢复，并用 `AsyncHandlerInterceptor.afterConcurrentHandlingStarted` 清理原线程。超时或断连还要考虑没有重新分派的情况，使用异步完成、超时和错误回调做幂等清理。

> SSE 与 WebSocket 的选型对比见 [04-中间件/05-SSE与WebSocket实时通信](../04-中间件/05-SSE与WebSocket实时通信.md)。

---

## 五、这条链路上的 5 个高频坑

### 5.0 先对号入座：现象 → 大概率出错的站（排查映射表）

接口"不对劲"时，别急着翻业务代码，先按**现象**定位到站，再决定去哪翻日志：

| 前端看到的现象 | 大概率出错的站 | 定位线索 / 本项目现状 |
|---|---|---|
| 404 | **站4** HandlerMapping 没找到方法 | 路径拼错 / `@RequestMapping` 前缀对不上 / 类不在包扫描范围；要统一 `Result` 需开 `throw-exception-if-no-handler-found` |
| 400 "缺少请求参数: xxx" | **站5** 参数解析 | `MissingServletRequestParameterException`（有专门 handler） |
| 400 且 message 是 DTO 里的文案 | **站6** `@Valid` 校验 | `MethodArgumentNotValidException` / `ConstraintViolationException` |
| 405 "请求方法不允许" | **站4** | 用 GET 打了 `@PostMapping` 接口（有专门 handler） |
| 500"系统内部错误"但明明是参数问题 | **站5** 类型转换 / Content-Type | `MethodArgumentTypeMismatchException`、`HttpMediaTypeNotSupportedException`（本为 415）本项目**无专门 handler → 落兜底 500**，建议各补一个 handler |
| 401 / 403 | **站2** Security 过滤链 | `UserSecurityConfig` 的 `authenticationEntryPoint` / `accessDeniedHandler` |
| 请求一直卡住、超时 | **站7** 业务执行 | 慢 SQL、下游 Feign 阻塞、连接池耗尽；`jstack` 看 Tomcat 线程在等谁 |
| 收到的不是 `Result` 结构 | 异常发生在 DispatcherServlet **之前** | Filter 里抛的异常 `@ControllerAdvice` 接不住（见 3.1 节） |

> 这张表的用法：**先分类"谁的锅"（路由 / 参数 / 业务 / 安全），再决定去哪翻日志**——比从头 debug 快一个数量级。

1. **参数名丢失**：`@RequestParam String sessionId` 在没开 `-parameters` 的工程里会报"找不到参数名"。
   项目根 POM 已开启 `maven.compiler.parameters`；@RequestParam/@RequestHeader 显式写名字更保险（项目全程显式写名）。
2. **`@RequestBody` 的流只能读一次**：Filter/Interceptor 里如果读了 body，后续 Jackson 反序列化会拿到空。
   做请求日志时可在 Filter 中用 `ContentCachingRequestWrapper` 包装，等下游读完再取缓存。它只缓存已读内容，无法让下游重新读取已被拦截器消费的输入流。
3. **校验注解不生效**：DTO 上写了 `@NotNull` 但方法参数**忘了加 `@Valid`**——最常见的一种"静默失效"。
4. **404 不走异常**：想统一 `Result` 结构就要开 `throw-exception-if-no-handler-found`，否则前端拿到的是容器默认 404 页面/空体。
5. **Filter 里的 ThreadLocal 不清理**：Tomcat 线程会复用，**下个请求可能带着上个请求的身份**。
   项目 `HeaderAuthenticationFilter` 在 `finally` 中清理身份。同步请求下 `TraceInterceptor` 在 `afterCompletion` 中清理追踪上下文，异步时要分线程处理，见第四节。

---

## 六、面试要点总结

> 一句话主线：**请求在 Servlet 容器里穿过 Filter → DispatcherServlet → HandlerMapping → HandlerAdapter（参数解析+校验）→ Controller → 返回值序列化；异常统一从 HandlerExceptionResolver 出口走 `@RestControllerAdvice`。**

```text
关键词：
九站链路 · DispatcherServlet（前端控制器不干业务）· HandlerMapping（URL→方法）· HandlerAdapter（参数解析）
四取数口：@RequestHeader / @RequestParam / @PathVariable / @RequestBody · ConversionService 类型转换
校验三异常：MethodArgumentNotValid（@RequestBody）/ BindException（对象绑定）/ ConstraintViolation（方法级 @Validated）
@Valid（标准）vs @Validated（Spring 方法级）· @RestController = @Controller + @ResponseBody
Filter（容器级，接不住 @ControllerAdvice）→ Interceptor（MVC 级，能拿 handler）→ AOP（方法级，能改参数返回值）
项目示例包括 HeaderAuthenticationFilter（finally 清理身份）、TraceInterceptor（afterCompletion 上报追踪信息）、CartController 和 CartAddDTO（参数与校验）、GlobalExceptionHandler（异常处理）、ChatController（SSE 异步分派）
```

### 高频追问链

1. **问：一个请求进来，Spring MVC 内部发生了什么？**
   答：按九站说：Filter → DispatcherServlet → HandlerMapping 找方法 → HandlerAdapter 解析参数（含 @Valid 校验）→ 反射调 Controller → 返回值经 HttpMessageConverter 序列化 → 异常走 HandlerExceptionResolver。
2. **追问：Filter、Interceptor、AOP 有什么区别？**
   答：归属不同（Servlet / MVC / Spring AOP）、能力不同（拿不到方法 / 拿到 handler / 拿到方法参数返回值）、顺序不同（外→内）；项目各有一个实体，分别是 `HeaderAuthenticationFilter`、`TraceInterceptor`、`IdempotentAspect`。
3. **再追问：Filter 里抛异常，全局异常处理器能接住吗？**
   答：不能。DispatcherServlet 之外抛出的异常不经过 `HandlerExceptionResolver`；要统一处理得在 Filter 内部自己写响应（Security 的 `authenticationEntryPoint` 就是这么做的）。
4. **再追问：参数校验失败为什么没有进入 Controller 方法？**
   答：校验在 HandlerAdapter 参数解析阶段完成，失败抛 `MethodArgumentNotValidException`，方法体尚未执行。
5. **再追问：SSE 接口为什么返回值是 `SseEmitter` 而不是 String？**
   答：需要"先返回、后持续推送"，SseEmitter 让请求线程立即归还，后续 token 由后台线程推送；也导致 ThreadLocal 上下文需要显式跨线程传播。

---

## 学习检查清单

- [ ] 能按顺序画出九站旅程，并说出每站的一句话职责
- [ ] 能区分四个取数注解的数据来源，并各举一个项目用法
- [ ] 能说清 `@Valid` 触发校验的完整链路（从 DTO 注解到 GlobalExceptionHandler）
- [ ] 能背出三种校验异常各自对应的场景
- [ ] 能用一张表说出 Filter / Interceptor / AOP 的三点区别 + 项目实体
- [ ] 能画出 A、B 两个拦截器在正常返回、B 拒绝、参数校验失败时的回调顺序，并解释为什么 `ex == null` 也可能是 HTTP 400
- [ ] 能解释"Filter 抛异常为什么接不住"和"404 为什么要开开关才走异常链"
- [ ] 能解释 SSE 接口的线程模型与 afterCompletion 时机差异

## 下一步

- [18-Spring 面试专练与追问链](18-Spring面试专练与追问链.md)：把 01~17 篇的知识点压缩成一份可直接背的面试答卷；
- [02-Spring微服务/README](README.md)：本模块 19 篇的完整地图与学习路径。
