# Spring 注解大全（Framework 7 / Boot 4 / Cloud 2026）

> 版本基准：Spring Framework 7（Spring Boot 4.2.0）/ Spring Cloud 2026.0.0 / Spring Cloud Alibaba 2025.1.0.0 / Spring AI 2.1.0（根 `pom.xml:39-42`）。
> 本文是 02-Spring微服务 的**注解字典**：按「声明 Bean → 注入 → 增强 → Web → 配置 → 微服务」归类，覆盖 150+ 个 Spring 自家注解。
> 读法：每节先说清这类注解解决什么问题，表里给「作用 + 关键属性 + 项目锚点（文件:行号）」。**有锚点＝本项目正在用；写 `—` 的是 Spring 提供但本项目未用**，别背成"项目用过"。
> 边界：只收 Spring 自家（含 Spring Boot / Cloud / Data / Security / AI）。Lombok、MyBatis-Plus、SpringDoc、JUnit、Jackson 的注解见 §十七「别认错」。

---

## 目录

| 节 | 主题 | 一句话 |
|---|---|---|
| 一 | 元注解 | 注解本身没有行为，处理它的基础设施才有 |
| 二 | IoC 容器与依赖注入 | 谁是 Bean、依赖从哪来 |
| 三 | Spring Boot 启动与自动配置 | 为什么"引个 starter 就能跑" |
| 四 | AOP | 调用前后加逻辑的所有注解 |
| 五 | 声明式事务 | `@Transactional` 全家桶 |
| 六 | 缓存 | `@Cacheable` 全家桶 |
| 七 | 事件、异步与调度 | 进程内事件 / 后台线程 / 定时任务 |
| 八 | Spring MVC / WebFlux / WebSocket | 一个 HTTP 请求靠哪些注解落到方法上 |
| 九 | 参数校验 | `@Valid` vs `@Validated` 与约束注解 |
| 十 | 异常处理 | 全局兜底的三件套 |
| 十一 | 测试注解 | `@SpringBootTest` 与切片测试 |
| 十二 | Spring Cloud 微服务 | Feign、负载均衡、Nacos 刷新、Seata、Sentinel |
| 十三 | Spring Data | MongoDB / JPA / Redis 的映射与查询注解 |
| 十四 | Spring Security | 方法级权限注解 |
| 十五 | 其它 Spring 生态 | Spring AI、Spring StateMachine |
| 十六 | 高频坑 Top 20 | 面试与线上故障的"一句话答案" |
| 十七 | 别认错：非 Spring 注解 | Lombok / MyBatis-Plus / SpringDoc / JUnit … |
| 十八 | 如何查全量注解 | 从 jar 和 Javadoc 自己翻 |
| 十九 | 学习检查清单 | 自测 |

---

### 一张图：注解串起的一次请求

```mermaid
flowchart TD
    A["@SpringBootApplication<br/>@EnableAutoConfiguration + @ConditionalOn* 装配"] --> B["@ComponentScan 扫 @Component/@Service<br/>@Configuration + @Bean 注册"]
    B --> C["@Autowired / @Value 注入依赖<br/>@ConfigurationProperties 绑配置"]
    C --> D["@RestController + @RequestMapping<br/>@RequestParam / @PathVariable / @RequestBody"]
    D --> E["@Valid / @Validated 校验<br/>@PreAuthorize 鉴权"]
    E --> F["@Transactional / @GlobalTransactional 事务<br/>@Cacheable / @CacheEvict 缓存"]
    F --> G["@TransactionalEventListener 发事件<br/>@Async 异步 / @Scheduled 定时"]
    D -. "抛异常" .-> H["@RestControllerAdvice<br/>@ExceptionHandler"]
    F -. "远程调用" .-> I["@FeignClient + @LoadBalancerClients<br/>@EnableDiscoveryClient"]
```

---

## 一、先懂元注解：注解为什么能生效

### 1.1 五个 Java 元注解 + 一个 Spring 元注解

| 注解 | 作用 | 容易忽略的点 |
|---|---|---|
| `@Retention` | 保留时机：`SOURCE` / `CLASS` / `RUNTIME` | Spring 靠反射在运行期读，**必须是 `RUNTIME`**；`SOURCE` 级别的只能给编译期处理器看（Lombok 就是） |
| `@Target` | 可贴在哪：`TYPE` / `FIELD` / `METHOD` / `PARAMETER` / `CONSTRUCTOR` / `ANNOTATION_TYPE` / `TYPE_USE` … | 自定义"组合注解"要同时写 `ANNOTATION_TYPE`，否则不能当别的注解的元注解 |
| `@Documented` | 进 Javadoc | 不影响运行 |
| `@Inherited` | 子类继承父类类上的注解 | 只对类继承有效，接口不算；但 Spring 的 `AnnotationUtils` 自己会找父类/接口上的注解，比 JDK 宽松 |
| `@Repeatable` | 同一位置可写多个同款注解 | 如 `@PropertySource` 可重复，也可用容器 `@PropertySources` |
| `@AliasFor` | **Spring 元注解**：属性别名、组合注解属性转发 | `@GetMapping.value` 是 `@RequestMapping.value` 的别名；`@SpringBootApplication.scanBasePackages` 会转发给 `@ComponentScan` |

**组合注解是 Spring 的灵魂**：

```java
@SpringBootApplication = @SpringBootConfiguration + @EnableAutoConfiguration + @ComponentScan
@RestController        = @Controller + @ResponseBody
@GetMapping            = @RequestMapping(method = GET)
@Configuration         = @Component（元注解链上）
```

`@SpringBootApplication`、`@RestController` 这些"注解的注解"之所以能生效，是因为 Spring 用 `AnnotatedElementUtils.findMergedAnnotation(...)` 递归找元注解，再把别名属性合并。

### 1.2 注解在哪个阶段、被谁处理

| 注解族 | 处理器 | 时机 |
|---|---|---|
| `@Component` 及派生、`@ComponentScan` | `ConfigurationClassParser` → `ClassPathScanningCandidateComponentProvider` | `refresh()` 的 `invokeBeanFactoryPostProcessors` 阶段 |
| `@Configuration` / `@Bean` / `@Import` | `ConfigurationClassPostProcessor`（BeanFactoryPostProcessor） | 同上 |
| `@Autowired` / `@Value` / `@Lookup` | `AutowiredAnnotationBeanPostProcessor` | Bean 实例化后 `populateBean` |
| `@PostConstruct` / `@PreDestroy` | `CommonAnnotationBeanPostProcessor` | Bean 初始化前 / 销毁前 |
| `@ConfigurationProperties` | `ConfigurationPropertiesBindingPostProcessor` | Bean 初始化前绑定 |
| `@Transactional` / `@Cacheable` / `@Async` / `@Aspect` | BeanPostProcessor 生成代理 + Advisor | **方法被调用时**拦截 |
| `@RequestMapping` | `RequestMappingHandlerMapping` | 单例 Bean 初始化后扫描注册 |
| `@Scheduled` | `ScheduledAnnotationBeanPostProcessor` | Bean 初始化后注册任务 |
| `@EventListener` | `EventListenerMethodProcessor` | 容器启动末期 |
| `@ConditionalOn*` | `ConditionEvaluator` + 各 `Condition` 实现 | 解析配置类时（远早于 Bean 实例化） |

> **核心记忆点**：注解只是"标签"，功能来自处理它的 `BeanPostProcessor` / `BeanFactoryPostProcessor` / `HandlerMapping`。面试问"注解为什么失效"，本质是问"处理它的那一层有没有走到"。

---

## 二、IoC 容器与依赖注入

### 2.1 组件声明：四个 stereotype + 配置类

| 注解 | 作用 | 关键属性 | 项目锚点 |
|---|---|---|---|
| `@Component` | 通用组件，被 `@ComponentScan` 扫到就注册成 Bean；默认 bean 名=类名首字母小写 | `value` 自定义 bean 名 | `ai-cs-knowledge/.../mq/KnowledgeSyncProducer.java:24` |
| `@Service` | 业务层语义；**本质也是 `@Component`**，没有额外代理行为 | `value` | `ai-cs-knowledge/.../service/KnowledgeVectorService.java:47` |
| `@Repository` | 数据层语义；额外享受 `PersistenceExceptionTranslationPostProcessor` 的异常转译（→ `DataAccessException`） | `value` | `ai-cs-chat/.../rag/graph/Neo4jGraphStore.java:34` |
| `@Controller` | MVC 控制器；`RequestMappingHandlerMapping` 会找它里面的 `@RequestMapping` 方法 | `value` | — |
| `@RestController` | `@Controller` + `@ResponseBody`：返回值直接走 `HttpMessageConverter` 写响应体 | `value` | `ai-cs-gateway/.../controller/HealthController.java:20` |
| `@Configuration` | 配置类（基于 `@Component`）；默认 `proxyBeanMethods=true`，CGLIB 保证 `@Bean` 方法互调返回同一实例 | `proxyBeanMethods`、`value` | `ai-cs-product/.../config/ProductCacheConfig.java:23` |
| `@Indexed` | 编译期生成候选组件索引，加速大工程扫描（`spring-context-indexer`） | — | 项目里出现的 `@Indexed` 是 MongoDB 的那个（§十三），不是这个 |

> 辨析：
> - **`@Service` vs `@Component`**：功能相同，只是分层语义。别答"@Service 会自动加事务"——事务来自 `@Transactional`。
> - **`@Repository` 的特别之处**：它是唯一有"额外行为"的 stereotype（异常转译）。
> - **`@RestController` vs `@Controller`**：前者每个方法隐式 `@ResponseBody`，不能返回视图名；后者返回 String 默认是视图名。
> - **`@Configuration(proxyBeanMethods = false)`**：lite 模式，不起 CGLIB 子类；`@Bean` 方法互调是普通 Java 调用（可能 new 多次），Spring 推荐只有不互调时关掉提速。

### 2.2 扫描、导入与配置来源

| 注解 | 作用 | 关键属性 |
|---|---|---|
| `@ComponentScan` | 指定要扫描的包；`@SpringBootApplication` 已自带到启动类所在包 | `basePackages`、`basePackageClasses`（类型安全）、`includeFilters` / `excludeFilters`（`FilterType.ANNOTATION/ASSIGNABLE_TYPE/REGEX`）、`lazyInit`、`useDefaultFilters` |
| `@ComponentScans` | 多个 `@ComponentScan` 的容器 | — |
| `@Import` | 把额外配置类/选择器导入容器：`@Configuration` 类、`ImportSelector`、`ImportBeanDefinitionRegistrar`、普通 `@Component` 类 | `value` |
| `@ImportResource` | 导入 XML Bean 配置（老项目迁移用） | `locations` |
| `@PropertySource` | 把 `.properties` 加进 `Environment`（**不直接支持 YAML**） | `value`、`encoding`、`ignoreResourceNotFound` |
| `@PropertySources` | 多个 `@PropertySource` | `value` |
| `@Profile` | 只有指定 profile 激活时才注册；`"dev"`、`"!prod"`、`"dev & cloud"` 都支持 | `value`（支持表达式） |
| `@Conditional` | 自定义条件（实现 `Condition` 接口，返回 boolean）；所有 Boot 条件注解都是它的派生 | `value` = 条件类数组 |

> **项目事实**：全套微服务没有手写 `@ComponentScan`——都靠 `@SpringBootApplication` 的默认行为（启动类在根包）。`@Import` 主要出现在自动配置和测试里（如 `@EnableCaching` 的元注解就 `@Import(CachingConfigurationSelector.class)`）。

### 2.3 依赖注入

| 注解 | 作用 | 关键属性 | 项目锚点 |
|---|---|---|---|
| `@Autowired` | 按类型注入；可贴构造器、Setter、字段、任意方法；默认 `required=true` | `required`；单构造器可省略；多候选时需 `@Qualifier` / `@Primary` | `ai-cs-chat/.../agent/safety/SafetyGuardService.java:60` |
| `@Qualifier` | 限定候选 Bean 的名称（或自定义限定符） | `value` | `ai-cs-chat/.../observability/ModelUsageRecorder.java:38` |
| `@Primary` | 多候选时优先选它 | — | `ai-cs-product/.../service/impl/SiliconFlowImageDescriptionService.java:33` |
| `@Value` | 注入配置占位符或 SpEL：`${aics.x:默认值}`、`#{...}` | `value` | `ai-cs-user/.../service/impl/UserServiceImpl.java:33` |
| `@Resource` | **Jakarta** JSR-250：先按名称、再按类型；Spring 用 `CommonAnnotationBeanPostProcessor` 支持它 | `name` | — |
| `@Inject` / `@Named` | **Jakarta** JSR-330：等价于 `@Autowired` / `@Qualifier` | — | — |
| `@Lookup` | 方法注入：单例里每次调用取原型 Bean（方法体可空） | `value` = bean name | — |
| `@Lazy` | 延迟初始化；贴在注入点上会注入一个延迟解析代理 | `value` 默认 true | `ai-cs-chat/.../config/VectorStoreConfig.java:74` |
| `@DependsOn` | 强制某个 Bean 先初始化（按 bean 名，不用于构造注入） | `value` | — |
| `@Order` | 只影响"排序"：注入集合、AOP 切面顺序、`@EventListener` 等；**不影响 Bean 初始化顺序** | `value` 越小越优先 | — |
| `@Priority` | JSR-250 的优先级（`@Autowired` 候选 + 排序） | `value` | — |
| `@Nullable` | Spring 的可空标记：`@Autowired(required=false)` 的替代写法之一 | — | — |

**`@Autowired` 的 4 种用法与解析规则**：

```java
// ① 构造器注入（推荐：final 字段 + 单构造器不用写 @Autowired）
public OrderService(OrderMapper mapper) { this.mapper = mapper; }

// ② 字段注入（项目里有历史用法，不推荐）
@Autowired private OrderMapper mapper;

// ③ Setter 注入
@Autowired public void setMapper(OrderMapper mapper) { util.setMapper(mapper); }

// ④ 方法/集合注入：把同类型所有实现注入 List/Map
@Autowired private List<PayChannel> channels;
```

- 解析顺序：按类型找候选 → 多候选用 `@Primary` / `@Priority` → 再按 `@Qualifier` 或参数名 / 字段名匹配 → 还不行抛 `NoUniqueBeanDefinitionException`。
- `ObjectProvider<T>`、`ObjectFactory<T>`、`Provider<T>`、`Optional<T>` 都可以用来做"可选依赖"。
- 推荐构造器注入：字段可 `final`、能提前暴露循环依赖、单测不用反射。

### 2.4 Bean 的定义、作用域与生命周期

| 注解 | 作用 | 关键属性 | 项目锚点 |
|---|---|---|---|
| `@Bean` | 在 `@Configuration` 方法上声明一个 Bean（适合第三方类、需要 `initMethod` 的） | `value`/`name`、`initMethod`、`destroyMethod`、`autowireCandidate`、`defaultCandidate` | `ai-cs-product/.../config/ProductCacheConfig.java:30` |
| `@Scope` | Bean 作用域：`singleton`（默认）、`prototype`、`request`、`session`、`application`、`websocket` | `value`、`proxyMode`（把短命 Bean 注入单例时必须 `ScopedProxyMode.TARGET_CLASS`） | — |
| `@PostConstruct` | 依赖注入完成后初始化回调（Jakarta 注解，Spring 处理） | — | `ai-cs-search/.../service/impl/SearchServiceImpl.java:45` |
| `@PreDestroy` | Bean 销毁前回调（原型 Bean 不触发） | — | `ai-cs-chat/.../rag/graph/Neo4jGraphStore.java:125` |
| `@DependsOn` | 初始化顺序 | `value` | — |

> 同族快捷注解：`@RequestScope` / `@SessionScope` / `@ApplicationScope` 是 `@Scope` 的派生（对应作用域 + 默认 `proxyMode = TARGET_CLASS`）。

**生命周期回调顺序**（背下来）：

```text
构造 → @Autowired/@Value 注入 → @PostConstruct
     → InitializingBean.afterPropertiesSet() → @Bean(initMethod="...")
     → 使用中
销毁 → @PreDestroy → DisposableBean.destroy() → @Bean(destroyMethod="...")
```

`@Bean(destroyMethod = "close")` 常见于连接池/客户端；`@Bean(destroyMethod = "")` 表示不要自动推断 `close`/`shutdown`。

**冷门但确实存在的 Spring 注解**：`@Configurable` / `@EnableSpringConfigured`（AspectJ 给 `new` 出来的对象注入）、`@EnableLoadTimeWeaving`（加载期织入）、`@EnableMBeanExport` / `@ManagedResource` / `@ManagedOperation` / `@ManagedAttribute`（JMX 导出）。日常业务几乎不用，见到别说不认识。

---

## 三、Spring Boot 启动与自动配置

### 3.1 启动三件套

| 注解 | 作用 | 关键属性 | 项目锚点 |
|---|---|---|---|
| `@SpringBootApplication` | = `@SpringBootConfiguration` + `@EnableAutoConfiguration` + `@ComponentScan` | `scanBasePackages`、`scanBasePackageClasses`、`exclude`、`excludeName`、`proxyBeanMethods` | `ai-cs-search/.../SearchApplication.java:10` |
| `@SpringBootConfiguration` | 标明"这是 Spring Boot 配置类"（`@Configuration` 的派生），通常只在启动类 | — | 每个 `*Application` |
| `@EnableAutoConfiguration` | 开启自动配置：`AutoConfigurationImportSelector` 读取 `META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports` 并筛选 | `exclude`、`excludeName` | 隐含在 `@SpringBootApplication` 里 |
| `@ComponentScan` | 扫业务 Bean（默认启动类所在包及子包） | 见 §2.2 | 隐含 |

> **Boot 4 关键变化**：自动配置类注册已从 `META-INF/spring.factories` 迁到 `META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports`（Boot 2.7 起）；写自定义 starter 看 [10-自定义Starter与自动装配](10-自定义Starter与自动装配.md)。

### 3.2 自动配置类与条件注解

| 注解 | 作用 | 项目锚点 |
|---|---|---|
| `@AutoConfiguration` | 声明"自动配置类"：`@Configuration` 的派生 + 自动配置排序属性和 `proxyBeanMethods=false` 默认 | `ai-cs-common/.../mq/MessagePublisherAutoConfiguration.java:31` |
| `@AutoConfigureBefore` / `@AutoConfigureAfter` / `@AutoConfigureOrder` | 自动配置类之间的**处理顺序**（不是 Bean 初始化顺序） | —（本项目用 `@AutoConfiguration` 自带属性） |
| `@ImportAutoConfiguration` | 测试里手动导入某个自动配置（不常用） | — |

**条件注解全家桶**（Boot 的灵魂）：

| 注解 | 成立条件 |
|---|---|
| `@ConditionalOnClass` / `@ConditionalOnMissingClass` | classpath 有/没有某个类；类不存在时用 `name = "..."` 字符串，避免读注解就 ClassNotFound |
| `@ConditionalOnBean` / `@ConditionalOnMissingBean` | 容器里已有/没有某 Bean；`@ConditionalOnMissingBean` 是自动配置"兜底"的核心（用户自定义了就退让） |
| `@ConditionalOnSingleCandidate` | 恰好一个候选，或有一个 `@Primary` |
| `@ConditionalOnProperty` | 配置属性满足条件：`prefix` + `name` + `havingValue` + `matchIfMissing` |
| `@ConditionalOnResource` | 某资源（`classpath:` / `file:`）存在 |
| `@ConditionalOnWebApplication` / `@ConditionalOnNotWebApplication` | 是/不是 Web 上下文（`type = SERVLET / REACTIVE / ANY`） |
| `@ConditionalOnExpression` | SpEL 表达式为 true |
| `@ConditionalOnJava` | JVM 版本在某个范围（`range = JavaVersion.JAVA_17` 等） |
| `@ConditionalOnCloudPlatform` | 运行在指定云平台（K8s 等） |
| `@ConditionalOnWarDeployment` | 部署在 WAR 容器（非嵌入式） |

**项目里的真实条件链**（`MessagePublisherAutoConfiguration.java:31-47`）：

```java
@AutoConfiguration
@ConditionalOnClass(...)
@ConditionalOnBean(...)
@ConditionalOnProperty(prefix = "aics.mq", name = "type", havingValue = "rocketmq")
@EnableConfigurationProperties(MessagePublisherProperties.class)
public class MessagePublisherAutoConfiguration {
    @Bean
    @ConditionalOnMissingBean(MessagePublisher.class)
    public MessagePublisher messagePublisher(...) { ... }
}
```

| 注解 | 项目锚点 |
|---|---|
| `@ConditionalOnProperty` | `ai-cs-common/.../mq/MessagePublisherAutoConfiguration.java:43`；`IdempotentAutoConfiguration.java:22` |
| `@ConditionalOnMissingBean` | `ai-cs-common/.../mq/MessagePublisherAutoConfiguration.java:47`；`MinioAutoConfiguration.java:21` |
| `@ConditionalOnClass` | `ai-cs-common/.../mq/MessagePublisherAutoConfiguration.java:41` |
| `@ConditionalOnBean` | `ai-cs-common/.../mq/MessagePublisherAutoConfiguration.java:42` |
| `@ConditionalOnWebApplication` | `ai-cs-common/.../autoconfigure/CommonWebAutoConfiguration.java:13` |

> **两个易错点**：
> 1. 条件注解在**解析配置类时**就求值（不是 Bean 实例化时）——`@ConditionalOnBean` 的答案可能受配置类处理顺序影响，所以官方要求它只写在自动配置类里，别写在业务 `@Configuration` 上。
> 2. `@ConditionalOnMissingBean` 只看当前已注册的 BeanDefinition，用户配置类一定先于自动配置处理，才保证"用户覆盖自动配置"可靠。

### 3.3 配置属性绑定

| 注解 | 作用 | 关键属性 | 项目锚点 |
|---|---|---|---|
| `@ConfigurationProperties` | 把 `prefix` 下的配置批量绑到对象字段/构造器；支持松散绑定（`a-b` ↔ `aB`）、元数据提示、失败快速校验 | `prefix`、`ignoreInvalidFields`、`ignoreUnknownFields` | `ai-cs-gateway/.../config/RateLimitProperties.java:20` |
| `@EnableConfigurationProperties` | 把指定类注册成配置属性 Bean（常配 `@ConfigurationPropertiesScan` 的自动版） | 配置类数组；`@EnableConfigurationProperties(FooProperties.class)` | `ai-cs-common/.../mq/MessagePublisherAutoConfiguration.java:32` |
| `@ConfigurationPropertiesScan` | 扫描指定包下的 `@ConfigurationProperties` 类并注册，免一个个 `@EnableConfigurationProperties` | `basePackages`、`basePackageClasses` | `ai-cs-gateway/.../GatewayApplication.java:12` |
| `@ConfigurationPropertiesBinding` | 标注一个 `Converter<String, T>` Bean，供配置绑定使用 | — | — |
| `@ConstructorBinding` | 指定用哪个构造器做构造器绑定；Boot 3+ 单构造器可省略 | — | — |

> **动态刷新重点**（2026-08 已补，详见 [03-Nacos注册与配置中心](03-Nacos注册与配置中心.md)）：
> - `@ConfigurationProperties` 不需要 `@RefreshScope`：RefreshEvent 后 `ConfigurationPropertiesRebinder` 自动重绑；
> - `@Value` 字段必须 `@RefreshScope` 才会重建；静态/final/构造期读取的字段**永远不刷新**。

### 3.4 Actuator / 其它 Boot 注解（公司项目常用，本项目未用）

| 注解 | 作用 |
|---|---|
| `@Endpoint` / `@WebEndpoint` | 声明一个 Actuator 端点（JMX / HTTP） |
| `@EndpointWebExtension` | 给已有端点补 Web 扩展操作 |
| `@ReadOperation` / `@WriteOperation` / `@DeleteOperation` | 端点的读 / 写 / 删操作 |
| `@Selector` | 端点路径变量 |
| `@JsonComponent` | 注册 Jackson 的 `JsonSerializer` / `JsonDeserializer` / `KeySerializer` |
| `@JsonMixin` | 给某个类注册 Jackson MixIn（不改原类） |

---

## 四、AOP：面向切面编程

### 4.1 注解清单

| 注解 | 作用 | 说明 |
|---|---|---|
| `@Aspect` | 声明切面类（通常同时是 `@Component`） | 项目唯一样本：`ai-cs-common/.../idempotent/IdempotentAspect.java:29` |
| `@Pointcut` | 声明可复用的切点表达式（一个空方法当签名） | `value`；`argNames` 可选 |
| `@Before` | 前置通知：目标方法执行前 | 切点表达式或 `@Pointcut` 方法名 |
| `@AfterReturning` | 返回通知：**正常返回后** | `returning = "result"` 绑定返回值 |
| `@AfterThrowing` | 异常通知：抛异常后 | `throwing = "ex"` 绑定异常 |
| `@After` | 最终通知：无论成功失败都执行（类似 finally） | — |
| `@Around` | 环绕通知：`ProceedingJoinPoint.proceed()` 前后都能做，最强大 | 项目样本：`IdempotentAspect.java:49` `@Around("@annotation(idempotent)")` |
| `@DeclareParents` | 引介：给已有类动态加接口实现（不常用） | `value`、`defaultImpl` |
| `@EnableAspectJAutoProxy` | 开启 `@Aspect` 自动代理（Spring Boot 的 AOP Starter 自动开，不用手写） | `proxyTargetClass`、`exposeProxy` |

### 4.2 五种通知的执行模型

```text
@Around 前 → @Before → 目标方法 → @AfterReturning → @After
                                ↘ 抛异常 → @AfterThrowing → @After
```

（上图是单个切面内的简化顺序；多切面时用 `@Order` 决定顺序，`@Around` 包 `@Before` 等。）

### 4.3 切点表达式速查

| 指示符 | 匹配什么 | 例子 |
|---|---|---|
| `execution(...)` | 方法签名（最常用） | `execution(* com.aics.order.service..*.*(..))` |
| `within(...)` | 某包/某类下的所有方法 | `within(com.aics.order.service.*)` |
| `this(...)` | 代理对象是某类型 | `this(com.aics.common.idempotent.Idempotent)` |
| `target(...)` | 目标对象是某类型 | `target(SomeService.class)` |
| `args(...)` | 实参类型匹配 | `args(String, ..)` |
| `@annotation(...)` | 方法上带某注解 | `@annotation(org.springframework.transaction.annotation.Transactional)` |
| `@within(...)` | 类上带某注解 | `@within(org.springframework.transaction.annotation.Transactional)` |
| `@target(...)` | 目标类带某注解 | — |
| `@args(...)` | 实参类上带某注解 | — |

**项目样本**（`IdempotentAspect`，去掉日志等）：

```java
@Aspect
public class IdempotentAspect {
    @Around("@annotation(idempotent)")   // 匹配所有带 @Idempotent 的方法
    public Object around(ProceedingJoinPoint joinPoint, Idempotent idempotent) throws Throwable {
        boolean acquired = redisTemplate.opsForValue().setIfAbsent(key, "1", ttl);
        if (!acquired) throw new IdempotentRejectException(idempotent.message());
        try {
            return joinPoint.proceed();   // 放行
        } catch (Throwable t) {
            redisTemplate.delete(key);     // 业务失败释放占位
            throw t;
        }
    }
}
```

### 4.4 代理失效的四种原因（与 `@Transactional` 共用）

1. **自调用**：`this.method()` 不经过代理 → 注解不生效。解法：注入自己 / `AopContext.currentProxy()`（需 `exposeProxy=true`） / 拆分 Bean。
2. **非 public**：JDK 动态代理只能代理接口的 public 方法；CGLIB 不能代理 final 类 / final / static / private 方法（不同版本对 protected 有限制）。
3. **对象不是 Spring Bean**：`new` 出来的没有代理。
4. **没有对应的代理创建者**：比如没有 `@EnableTransactionManagement` / 对应 starter，或切点没匹配上。

---

## 五、声明式事务

### 5.1 注解清单

| 注解 | 作用 | 项目锚点 |
|---|---|---|
| `@Transactional` | 声明式本地事务；由 `TransactionInterceptor`（AOP）在方法前后 begin/commit/rollback | `ai-cs-product/.../service/impl/ProductServiceImpl.java:190`；`ai-cs-order/.../OrderServiceImpl.java:98` |
| `@EnableTransactionManagement` | 开启 `@Transactional` 注解驱动（Boot 自动配置，一般不用手写） | 测试手动装配：`ai-cs-order/.../OrderCreateTxWiringTest.java:103` |
| `@GlobalTransactional` | **Seata** 全局事务（Spring Cloud Alibaba，不是 Spring Framework）；标在全局事务入口（TM）方法 | `ai-cs-order/.../service/impl/OrderCreateTxService.java:78` |
| `@GlobalLock` | Seata 全局锁：在非全局事务分支里检查全局锁（读已提交隔离的补充） | — |
| `@Rollback` / `@Commit` | 测试里控制事务自动回滚 / 提交（`@Rollback` 默认 true，测试方法默认回滚） | — |
| `TransactionPhase` | `@TransactionalEventListener` 的 phase 枚举（§7） | — |

### 5.2 `@Transactional` 属性全表

| 属性 | 默认值 | 说明 |
|---|---|---|
| `value` / `transactionManager` | `""` | 指定 `TransactionManager` Bean 名；多数据源时用 `value`/`transactionManager` 选；也可用 `@Transactional("orderTx")` 简写 |
| `propagation` | `REQUIRED` | 传播行为（见下表 7 种） |
| `isolation` | `DEFAULT` | 隔离级别 `DEFAULT` / `READ_UNCOMMITTED` / `READ_COMMITTED` / `REPEATABLE_READ` / `SERIALIZABLE`；实际由数据库支持决定 |
| `timeout` | `-1` | 事务超时秒数；-1 不超时；超时抛 `TransactionTimedOutException` |
| `readOnly` | `false` | 只读 "hint"：一些数据库/驱动会优化，**不是强校验**，写操作仍可能成功 |
| `rollbackFor` | `{}` | 默认只对 `RuntimeException` 和 `Error` 回滚；**受检异常默认提交**——所以要写 `rollbackFor = Exception.class` |
| `rollbackForClassName` / `noRollbackFor` / `noRollbackForClassName` | `{}` | 同上，按类名 / 不回滚 |
| `label` | `""` | 事务标签，给监控/日志用 |

### 5.3 七种传播行为（面试必背）

| 传播行为 | 有外层事务时 | 无外层事务时 | 一句话 |
|---|---|---|---|
| `REQUIRED`（默认） | 加入外层，同一事务 | 新建事务 | 有就加，没有就建 |
| `REQUIRES_NEW` | 挂起外层，新建自己的事务 | 新建事务 | 内外独立，内层提交后外层回滚也回不去 |
| `NESTED` | 在**保存点**（savepoint）里跑 | 同 `REQUIRED` | 内层回滚只回滚到保存点，外层可以继续；外层回滚会带走内层 |
| `SUPPORTS` | 加入外层 | **非事务**执行 | 有就加，没有就裸跑 |
| `NOT_SUPPORTED` | 挂起外层，非事务执行 | 非事务执行 | 有事务也要挂起 |
| `MANDATORY` | 加入外层 | **抛异常** `IllegalTransactionStateException` | 必须有外层事务 |
| `NEVER` | **抛异常** | 非事务执行 | 有事务就报错 |

### 5.4 失效场景（与 15 篇呼应）

1. 自调用（`this.foo()`）、private / final / static 方法；
2. 类不是 Spring Bean，或异常被 `catch` 后吞掉；
3. 抛的是受检异常但没配 `rollbackFor`（默认不回滚）；
4. 开了新线程（`@Async` / 手写线程池）→ 事务上下文不传播；
5. 多数据源没有指定正确的 `transactionManager`；
6. `@Transactional` 贴在 **接口** 上，且用的是 CGLIB 代理（默认 `proxyTargetClass=true`）→ 不生效；应贴实现类 public 方法；
7. 传播行为选错（比如调用方是 `REQUIRED`，内层 `NESTED` 创建 savepoint 需要 JDBC 支持）。

> 原理、传播模型与七个失效排查步骤见 [15-SpringAOP与声明式事务原理](15-SpringAOP与声明式事务原理.md)。

---

## 六、缓存（Spring Cache）

### 6.1 注解清单

| 注解 | 作用 | 关键属性 | 项目锚点 |
|---|---|---|---|
| `@EnableCaching` | 开启注解驱动的缓存（Boot 自动配置 `CacheManager`） | `order`、`mode`、`proxyTargetClass` | `ai-cs-product/.../config/ProductCacheConfig.java:24` |
| `@Cacheable` | 查缓存：命中就直接返回，不进方法；未命中执行方法并写缓存 | `cacheNames`/`value`、`key`、`keyGenerator`、`condition`、`unless`、`sync`、`cacheManager`、`cacheResolver` | `ai-cs-product/.../service/impl/ProductServiceImpl.java:109` |
| `@CachePut` | 每次都执行方法，再把返回值写入缓存（更新场景） | 同上（无 `sync`） | — |
| `@CacheEvict` | 删除缓存；`allEntries=true` 全清；`beforeInvocation=true` 方法执行前就删（异常也删） | `allEntries`、`beforeInvocation`、`key`、`condition` | `ProductServiceImpl.java:119` |
| `@Caching` | 组合多个注解（多 cache 的 put/evict） | `cacheable`、`put`、`evict` | — |
| `@CacheConfig` | 类级别共享 `cacheNames` / `keyGenerator` / `cacheManager` / `cacheResolver` | 同上 | — |

### 6.2 关键概念

- **默认 key**：`SimpleKeyGenerator` → 无参 `SimpleKey.EMPTY`；单参用这个参数；多参用 `SimpleKey(...)`。**建议显式写 `key`**，否则参数顺序一变 key 就变了。
- `key` 的 SpEL 变量：`#p0` / `#a0`（第 1 个参数）、`#参数名`、`#root.methodName`、`#root.args[0]`；`unless` 里还能用 `#result`。
- `condition` 在方法**执行前**判断（只能看参数）；`unless` 在方法**执行后**判断（能看 `#result`）。两者为 true 时：`condition=false` 不缓存；`unless=true` 不缓存。
- `sync = true`：同一 key 只允许一个线程算，其余等待；只对单 JVM + provider 生效；项目商品详情就是 `@Cacheable(cacheNames = ..., key = "#id", sync = true)`（`ProductServiceImpl.java:109`）。
- 默认返回值 `null` 也会被缓存（Redis `disableCachingNullValues` 可关，项目 `ProductCacheConfig` 就关了）。
- 同一个类里 `this.a()` 调 `@Cacheable` 方法不经过代理 → 缓存失效。

```java
@Cacheable(cacheNames = ProductCacheConfig.PRODUCT_DETAIL, key = "#id", sync = true)
public ProductVO getProductDetail(Long id) { ... }

@CacheEvict(cacheNames = ProductCacheConfig.PRODUCT_DETAIL, key = "#id")
public ProductVO updateProduct(Long id, ProductUpdateDTO dto) { ... }
```

> 分层 TTL（商品详情 30 分钟、分类 10 分钟）与 `RedisCacheManagerBuilderCustomizer` 配置见 [09-SpringCache与事务领域事件](09-SpringCache与事务领域事件.md)。

---

## 七、事件、异步与调度

### 7.1 事件

| 注解 | 作用 | 关键属性 | 项目锚点 |
|---|---|---|---|
| `@EventListener` | 监听任意应用事件（实现 `ApplicationListener` 的注解版）；方法参数即事件类型 | `classes`（按类型）、`condition`、`id` | `ai-cs-order/.../event/OrderTimeoutEventListener.java:23` |
| `@TransactionalEventListener` | 只在**事务边界的某个阶段**执行，是 `@EventListener` 的加强版 | `phase`、`fallbackExecution`、`condition`、`classes` | `ai-cs-order/.../event/OrderPaidEventListener.java:30` |
| `@Order` | 多个监听器的执行顺序 | `value` | — |

**`TransactionPhase` 四种（项目已补全四阶段样例，见 09 篇）**：

| phase | 时机 | 典型场景 |
|---|---|---|
| `BEFORE_COMMIT` | 提交前（事务仍可回滚） | 同事务内最后校验；抛异常可阻止提交 |
| `AFTER_COMMIT`（默认） | 提交成功后 | 发通知、删缓存、审计记录等不可回滚的副作用；**这里抛异常回滚不了事务** |
| `AFTER_ROLLBACK` | 回滚后 | 补偿告警 |
| `AFTER_COMPLETION` | 提交或回滚都执行 | 资源清理 |

```java
@TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
public void onOrderPaid(OrderPaidEvent event) { ... }   // 订单落库并提交后才发通知
```

- 默认**同步**执行在发事件线程上（同一事务线程）；要异步就加 `@Async`。
- `fallbackExecution = true`：没有事务时也执行；默认没有事务则事件被丢弃。
- `@EventListener` 的 `condition` 是 SpEL（如 `#event.type == 'PAID'`）。

### 7.2 异步

| 注解 | 作用 | 关键属性 |
|---|---|---|
| `@EnableAsync` | 开启 `@Async`（Boot 可自动配置，需自己定义 `TaskExecutor` Bean 才用得上） | `order`、`mode`、`proxyTargetClass` |
| `@Async` | 把方法丢到线程池异步执行；返回 `void` / `Future` / `CompletableFuture` | `value` = 指定 `TaskExecutor` Bean 名 |
| `@Async` 的自定义异常处理 | `void` 方法的异常只能进 `AsyncUncaughtExceptionHandler`，不会抛给调用方 | — |

**必知坑**：`@Async` 是代理，自调用 / private / final 无效；线程内**没有**调用方的事务上下文；线程池不要用 `Executors.newFixedThreadPool`，用 `ThreadPoolTaskExecutor` 并设置拒绝策略（见 16 篇）。

### 7.3 定时任务

| 注解 | 作用 | 关键属性 | 项目锚点 |
|---|---|---|---|
| `@EnableScheduling` | 开启 `@Scheduled` 扫描 | — | `ai-cs-order/.../OrderApplication.java:16` |
| `@Scheduled` | 定时执行：`cron`（6 段：秒 分 时 日 月 周）/ `fixedDelay` / `fixedRate` / `initialDelay` · 带 `String` 后缀的版本来读配置 | `cron`、`zone`、`fixedDelay`、`fixedRate`、`initialDelay`、`timeUnit`、`scheduler` | `ai-cs-order/.../task/OrderTimeoutScheduler.java:29`（`fixedDelay = 300000, initialDelay = 60000`） |
| `@Schedules` | 多个 `@Scheduled` 的容器 | `value` | — |

**坑**：Spring Boot 默认 `TaskScheduler` 是**单线程**——一个 `@Scheduled` 跑太久会挡住其他任务（可配置 `spring.task.scheduling.pool.size`）；`fixedRate` 是固定频率（上一次开始到下一次开始），`fixedDelay` 是上次结束后再等。多实例部署每个实例都会跑 → 要用分布式锁或 XXL-Job；项目 `@Scheduled` 与 `@XxlJob` 双通道执行同一份 `cancelExpiredOrder`，见 12/13 篇。

---

## 八、Spring MVC / WebFlux / WebSocket

### 8.1 控制器与映射

| 注解 | 作用 | 关键属性 |
|---|---|---|
| `@Controller` | MVC 控制器（见 §2.1） | `value` |
| `@RestController` | = `@Controller` + `@ResponseBody` | `value` |
| `@RequestMapping` | 类级/方法级 URL 映射 | `value`/`path`、`method`、`params`、`headers`、`consumes`、`produces` |
| `@GetMapping` | `@RequestMapping(method = GET)` 的快捷方式 | 同上（无 `method`） |
| `@PostMapping` | POST 快捷方式 | 同上 |
| `@PutMapping` | PUT | 同上 |
| `@DeleteMapping` | DELETE | 同上 |
| `@PatchMapping` | PATCH | 同上 |

```java
@RestController
@RequestMapping("/api/order")
@Validated
public class OrderController {
    @PostMapping("/create")
    public Result<OrderVO> create(@RequestHeader("X-User-Id") Long userId,
                                  @Valid @RequestBody OrderCreateDTO dto) { ... }
}
```

### 8.2 取参数：10 个常用注解

| 注解 | 取什么 | 关键属性 | 备注 |
|---|---|---|---|
| `@RequestParam` | 查询参数 / 表单字段 / 文件 | `value`/`name`、`required`、`defaultValue` | 缺失且 required → 400；`@RequestParam Map<String,String>` 接全部 |
| `@PathVariable` | URI 模板变量 `/{id}` | `value`/`name`、`required` | 名字要和 `{id}` 一致；可 `Map<String,String>` 接全部 |
| `@RequestHeader` | 请求头 | `value`/`name`、`required`、`defaultValue` | 项目大量 `@RequestHeader("X-User-Id")` |
| `@CookieValue` | Cookie | 同上 | — |
| `@RequestBody` | 请求体（JSON/XML，`HttpMessageConverter` 反序列化） | `required` | 只能一个；GET 一般没有 body；流只能读一次 |
| `@RequestPart` | multipart 的一个 part（文件或 JSON） | `value`/`name`、`required` | 文件+JSON 混合上传用 |
| `@ModelAttribute` | 表单/查询参数绑定到对象 | `value`/`name` | 方法级写法可往 Model 放数据 |
| `@RequestAttribute` | **服务端** `request.setAttribute` 的值 | `value`/`name`、`required` | 不是请求参数！ |
| `@SessionAttribute` | session 属性 | `value`/`name`、`required` | 配合 `@SessionAttributes` |
| `@MatrixVariable` | URL 矩阵变量 `/cars;color=red` | `value`、`pathVar`、`defaultValue` | 要 `PathMatchConfigurer` 开 |

补充：`@JsonView`、`@JsonProperty` 是 Jackson 的（§十七）；`@DateTimeFormat`、`@NumberFormat` 是 Spring 的格式化注解，作用于参数/模型字段，**不是** Jackson 的 JSON 格式。

### 8.3 返回、跨域与全局配置

| 注解 | 作用 |
|---|---|
| `@ResponseBody` | 返回值走消息转换器写响应体（不找视图） |
| `@ResponseStatus` | 指定响应状态码与 reason；可贴处理方法或自定义异常类；`GatewayFallbackController.java:21` |
| `@CrossOrigin` | 单方法/类级 CORS；`origins`、`methods`、`allowedHeaders`、`allowCredentials`、`maxAge`；全局 CORS 用 `WebMvcConfigurer.addCorsMappings` |
| `@ControllerAdvice` / `@RestControllerAdvice` | 全局横切：`@ExceptionHandler`、`@InitBinder`、`@ModelAttribute` 三件套（§十） |
| `@InitBinder` | 自定义某控制器的 `WebDataBinder`：注册 `PropertyEditor`/`Converter`、`setDisallowedFields` 防字段注入 |
| `@SessionAttributes` | 类级：把 Model 的某属性存到 session |
| `@EnableWebMvc` | 完全接管 MVC（会退出 Boot 的 `WebMvcAutoConfiguration`，慎用） |
| `@EnableWebFlux` | 开启 WebFlux 注解编程模型（Boot 自动开） |

### 8.4 WebFlux 差异

- `@RestController` / `@RequestMapping` / `@RequestParam` / `@PathVariable` / `@RequestBody` 在 WebFlux **完全通用**；
- 参数可以接 `Mono<T>` / `Flux<T>` / `ServerWebExchange` / `ServerHttpRequest`；
- 函数式路由用 `RouterFunction<ServerResponse>` + `HandlerFunction`，不用注解；
- 阻塞代码（JDBC）不要放在 WebFlux 事件循环线程里；项目网关是 WebFlux，业务服务是 MVC（Servlet）。

### 8.5 WebSocket / STOMP

| 注解 | 作用 | 项目锚点 |
|---|---|---|
| `@EnableWebSocketMessageBroker` | 开启 STOMP over WebSocket 消息代理 | `ai-cs-notify/.../config/StompWebSocketConfig.java:15` |
| `@EnableWebSocket` | 开启低级 WebSocket（`WebSocketConfigurer` + `WebSocketHandler`） | `ai-cs-notify/.../config/WebSocketConfig.java:22` |
| `@MessageMapping` | STOMP 客户端发消息的入口（类似 `@RequestMapping`） | — |
| `@SubscribeMapping` | 订阅时一次性返回（不经过 broker 广播） | — |
| `@SendTo` / `@SendToUser` | 把返回值发到指定目的地 / 指定用户（`broadcast=false` 只发自己） | — |
| `@DestinationVariable` | 取目的地里的模板变量 | — |

### 8.6 Spring 6+ 的声明式 HTTP 接口（本项目用 OpenFeign，未用）

`@HttpExchange`、`@GetExchange`、`@PostExchange`、`@PutExchange`、`@DeleteExchange`、`@PatchExchange`：写在接口方法上，由 `HttpServiceProxyFactory` 生成代理调用 HTTP，思路上和 `@FeignClient` 类似。

---

## 九、参数校验（Jakarta Bean Validation + Spring 适配）

> 约束注解来自 **Jakarta Bean Validation**（`jakarta.validation.constraints.*`），不是 Spring 自己的；但"谁来触发、怎么报错"由 Spring 管。`@Validated` 是 Spring 的。

### 9.1 触发入口

| 注解 | 全名 | 作用 |
|---|---|---|
| `@Valid` | `jakarta.validation.Valid` | Jakarta 标准注解，触发对象校验和级联校验；**不能指定分组** |
| `@Validated` | `org.springframework.validation.annotation.Validated` | Spring 注解，支持分组；贴在 `@RequestBody` 参数上可指定分组，贴在类上可让方法级校验走代理 |

```java
@RestController
@Validated                                  // 类级：开启方法参数约束校验
public class SearchController { ... }

@PostMapping("/create")
public Result<OrderVO> create(@Valid @RequestBody OrderCreateDTO dto) { ... }
//                                      ↑ 校验 DTO 字段上的 @NotNull / @NotBlank ...
```

| 场景 | 用哪个 | 失败异常 |
|---|---|---|
| `@RequestBody` DTO 校验 | `@Valid` 或参数级 `@Validated(Group.class)` | `MethodArgumentNotValidException` |
| 表单/查询对象绑定 | `@Valid` | `BindException` |
| 方法参数上的直接约束（如 `@RequestParam @Min(1) Integer page`） | 类上 `@Validated` 时走代理 | `ConstraintViolationException`；Spring MVC 6.1+ 去掉类级 `@Validated` 时通常是 `HandlerMethodValidationException` |
| 分组校验 | `@Validated(UpdateGroup.class)` | 同上 |

**项目锚点**：`@Valid` → `ai-cs-product/.../controller/ProductController.java:117`；`@Validated` → `ai-cs-search/.../controller/SearchController.java:25`；`@NotBlank` → `ai-cs-order/.../dto/EligibilityQueryDTO.java:15`；异常处理 → `ai-cs-common/.../exception/GlobalExceptionHandler.java`（`MethodArgumentNotValidException` / `BindException` / `ConstraintViolationException` 三个 handler）。

### 9.2 常用约束注解

| 注解 | 含义 | 注意 |
|---|---|---|
| `@NotNull` | 不能为 null | 空字符串 `""` 可以通过 |
| `@Null` | 必须为 null | — |
| `@NotBlank` | 字符串非 null 且 `trim()` 后长度 > 0 | 只能用于字符序列 |
| `@NotEmpty` | 非 null 且长度 > 0 | 字符串/集合/数组/Map |
| `@Size(min, max)` | 长度/大小在范围 | 集合、字符串、数组、Map |
| `@Min` / `@Max` | 数值最小/最大 | 对 `BigDecimal` 有精度坑（用 `@DecimalMin`） |
| `@DecimalMin` / `@DecimalMax` | 小数字符串范围；`inclusive=false` 开区间 | — |
| `@Digits(integer, fraction)` | 整数位/小数位位数上限 | — |
| `@Positive` / `@PositiveOrZero` / `@Negative` / `@NegativeOrZero` | 正/非负/负/非正 | — |
| `@Pattern(regexp = ...)` | 正则匹配 | 只对字符序列；null 合法 |
| `@Email` | 邮箱格式（宽松） | — |
| `@AssertTrue` / `@AssertFalse` | 布尔必须 true/false | — |
| `@Future` / `@FutureOrPresent` / `@Past` / `@PastOrPresent` | 时间前后 | — |
| `@Valid` | 级联到嵌套对象 | 不写不会递归校验 |

> **重要规则**：Bean Validation 的约束注解**把 null 视为合法**（除了 `@NotNull` 等），所以 `@Size` 还要配 `@NotNull`；`@NotBlank` 已包含非 null。

### 9.3 分组与自定义约束

```java
public interface Create {}
public interface Update {}
public class UserDTO {
    @NotNull(groups = Update.class) @Null(groups = Create.class)
    private Long id;
    @NotBlank(groups = {Create.class, Update.class}) private String name;
}
// Controller: @Validated(Update.class) @RequestBody UserDTO dto
```

| 注解 | 作用 |
|---|---|
| `@GroupSequence` | 规定多个校验组的执行顺序（前一组失败后一组不校验） |
| `@ConvertGroup(from, to)` | 级联校验时把 A 组转成 B 组 |
| `@Constraint(validatedBy = ...)` | 声明自定义约束注解，handler 实现 `ConstraintValidator<A, T>` |

> `@Constraint` 的自定义注解模板要带 `message()`、`groups()`、`payload()` 三个属性。

### 9.4 Spring 的格式化注解（不属于 Bean Validation）

| 注解 | 作用 |
|---|---|
| `@DateTimeFormat(pattern = "yyyy-MM-dd HH:mm:ss")` | 查询参数 / 表单字段的 String ↔ Date/LocalDateTime（JSON 不走它） |
| `@NumberFormat(pattern = "#,###.##")` | 数字格式转换 |

---

## 十、异常处理

| 注解 | 作用 | 关键属性 | 项目锚点 |
|---|---|---|---|
| `@ControllerAdvice` | 全局处理类：集中 `@ExceptionHandler` / `@InitBinder` / `@ModelAttribute` | `basePackages`、`assignableTypes`、`annotations`、`order`（或 `@Order`） | — |
| `@RestControllerAdvice` | `@ControllerAdvice` + `@ResponseBody`：返回值直接写 JSON | 同上 | `ai-cs-common/.../exception/GlobalExceptionHandler.java:27` |
| `@ExceptionHandler` | 捕获指定异常类型，方法可返回 `Result` / `ResponseEntity` / `ProblemDetail` | `value`（异常类型数组）、`order` | `GlobalExceptionHandler.java:35` |
| `@ResponseStatus` | 给处理方法或异常类指定 HTTP 状态码 / reason | `code`、`reason` | `GlobalExceptionHandler` 多个方法；`GatewayFallbackController.java:21` |

```java
@RestControllerAdvice
public class GlobalExceptionHandler {
    @ExceptionHandler(MethodArgumentNotValidException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public Result<Void> onInvalid(MethodArgumentNotValidException e) {
        String msg = e.getBindingResult().getFieldErrors().stream()
                .map(FieldError::getDefaultMessage).collect(Collectors.joining("; "));
        return Result.fail(400, msg);
    }
}
```

**选择顺序**：控制器内 `@ExceptionHandler` → `@ControllerAdvice`（有 `@Order` 按顺序）→ 更具体的异常类型优先（按继承树）。

**不要混淆**：`ResponseStatusException`、`ProblemDetail` 是类不是注解；Spring 6 的 `RFC 7807` 问题详情支持是 `ResponseEntity` 的另一种返回姿势。

---

## 十一、测试注解

### 11.1 启动整个上下文 / 切片

| 注解 | 作用 | 项目锚点 |
|---|---|---|
| `@SpringBootTest` | 启动完整 Spring Boot 上下文；`webEnvironment = RANDOM_PORT / DEFINED_PORT / MOCK / NONE`；可 `properties` / `args` / `classes` | `ai-cs-user/src/test/.../UserApiEndToEndTest.java:27` |
| `@SpringJUnitConfig` | Spring Test 的 JUnit 5 入口（不启动 Boot 的完整自动配置），配 `classes` 指定配置 | `ai-cs-order/src/test/.../OrderCreateTxWiringTest.java:55` |
| `@WebMvcTest` | 只装 MVC 切片（Controller + Advice + 转换器…），不装 Service/Mapper；常配 `@MockitoBean` | `ai-cs-user/src/test/.../UserSecurityIntegrationTest.java:25` |
| `@DataJpaTest` / `@JdbcTest` | 数据层切片（JPA / JDBC），默认事务回滚 | — |
| `@RestClientTest` / `@JsonTest` | RestClient 切片 / JSON 序列化切片 | — |
| `@TestConfiguration` | 测试专用的配置类（不会被主组件扫描误扫） | `ai-cs-chat/src/test/.../config/VectorStoreConfigTest.java:45` |
| `@AutoConfigureMockMvc` | 给 `@SpringBootTest` 加 MockMvc 自动配置 | `UserApiEndToEndTest.java:39` |
| `@AutoConfigureTestDatabase` | 测试数据库替换（H2 等） | — |

### 11.2 环境、属性与复用的工具注解

| 注解 | 作用 |
|---|---|
| `@ActiveProfiles("test")` | 激活指定 profile（项目：`UserApiEndToEndTest.java:40`） |
| `@TestPropertySource(properties = ..., locations = ...)` | 测试专属属性源（优先级高于配置文件） |
| `@DynamicPropertySource` | 静态方法里动态注册属性（Testcontainers 端口等最常用） |
| `@MockitoBean` / `@MockitoSpyBean` | Spring Boot 3.4+ 的新一代 mock Bean 注解（替换已弃用的 `@MockBean` / `@SpyBean`）；项目：`UserSecurityIntegrationTest.java:36` |
| `@MockitoSettings` | Mockito 的宽松级别等设置（`org.mockito.junit.jupiter`） |
| `@TestConstructor` | 测试类构造器注入模式（`ALL` / `AUTOWIRE`） |
| `@DirtiesContext` | 标记测试后关闭/重建上下文（慢，少用） |
| `@Sql` / `@SqlGroup` | 测试方法前后执行 SQL 脚本 |
| `@Rollback` / `@Commit` | 覆盖测试事务默认回滚 |
| `@BeforeTransaction` / `@AfterTransaction` | 在测试事务开启前 / 结束后执行 |
| `@LocalServerPort` / `@LocalManagementPort` | 注入随机端口（`RANDOM_PORT` 时） |
| `@WithMockUser` / `@WithUserDetails` / `@WithAnonymousUser` | Spring Security 测试用户 |

> 其它 Spring Test 还提供 `@ContextConfiguration`、`@ContextHierarchy`、`@WebAppConfiguration`、`@TestExecutionListeners` 等；日常 Boot 项目基本用 `@SpringBootTest` 或某个 slice。

---

## 十二、Spring Cloud 微服务

### 12.1 服务发现与配置刷新

| 注解 | 作用 | 项目锚点 |
|---|---|---|
| `@EnableDiscoveryClient` | 开启服务发现客户端（Nacos）；**现在的版本其实不写也会自动开**，项目显式写以示声明 | `ai-cs-user/.../UserApplication.java:12` 等所有启动类 |
| `@RefreshScope` | 该 Bean 在 Nacos 配置变更后销毁重建（`@Value` 必须配它才动态刷新） | `ai-cs-chat/.../modelrouter/ModelRouterProperties.java:21` |

> `@RefreshScope` 与 `@ConfigurationProperties` 的差异（重绑 vs 重建）见 [03-Nacos注册与配置中心](03-Nacos注册与配置中心.md) 第九节；`ModelRouterProperties` 是全项目此前唯一使用 `@RefreshScope` 的地方。

### 12.2 OpenFeign 与负载均衡

| 注解 | 作用 | 关键属性 | 项目锚点 |
|---|---|---|---|
| `@EnableFeignClients` | 扫描并注册标了 `@FeignClient` 的接口为代理 Bean | `basePackages`、`basePackageClasses`、`defaultConfiguration`、`clients` | `ai-cs-order/.../OrderApplication.java:15` |
| `@FeignClient` | 声明一个远程服务客户端（`name` 是服务名，不是域名） | `name`/`value`、`contextId`、`url`（直连）、`path`（统一前缀）、`configuration`、`fallback`、`fallbackFactory`、`primary`、`qualifiers` | `ai-cs-order/.../client/ProductClient.java:27` |
| `@SpringQueryMap` | 把 POJO 字段拼成 query string | — | — |
| `@LoadBalanced` | 给 `RestTemplate` / `WebClient.Builder` Bean 加负载均衡拦截器（`http://服务名/...` 才生效） | — | `ai-cs-pay/.../config/PayRestTemplateConfig.java:15` |
| `@LoadBalancerClient` / `@LoadBalancerClients` | 为某个/所有服务指定自定义负载均衡配置（如自定义负载均衡器） | `name`/`value`、`defaultConfiguration`、`configuration` | `ai-cs-gateway/.../config/LoadBalancerConfig.java:34` |

**`@FeignClient` 的 `contextId` 为什么重要**：同一个服务名（如 `ai-cs-order`）在同一个应用里有多个客户端接口、或要各自不同 `configuration` 时，不写 `contextId` 会撞默认 context 名（`spring.cloud.openfeign.client.config.<name>`）；项目里给每个客户端都写了 `contextId`（`afterSale`、`productClient` …）。

### 12.3 流控、熔断与分布式事务

| 注解 | 作用 | 关键属性 | 项目锚点 |
|---|---|---|---|
| `@SentinelResource` | 声明一个 Sentinel 资源，指定流控/降级回调 | `value`、`blockHandler`（同签名的静态方法，需**同签名+BlockException**）、`blockHandlerClass`、`fallback`、`fallbackClass`、`exceptionsToIgnore`、`defaultFallback` | `ai-cs-chat/.../controller/ChatController.java:79`（`blockHandler = "chatSendBlocked"`） |
| `@CircuitBreaker` | Resilience4j 熔断（Spring Cloud CircuitBreaker 生态） | `name`、`fallbackMethod` | `ai-cs-chat/.../service/impl/VisionModelClient.java:155` |
| `@Retry` | Resilience4j 重试 | `name`、`fallbackMethod` | `VisionModelClient.java:154` |
| `@TimeLimiter` | 超时控制（通常要求返回 `CompletableFuture`） | `name` | `VisionModelClient.java:153` |
| `@Bulkhead` / `@RateLimiter` | 舱壁隔离 / 限流 | `name`、`fallbackMethod` | — |
| `@GlobalTransactional` | Seata 全局事务入口 | `name`、`rollbackFor`、`noRollbackFor`、`timeoutMills` | `ai-cs-order/.../OrderCreateTxService.java:78` |
| `@GlobalLock` | Seata 全局锁检查 | — | — |

> **注意**：`@GlobalTransactional` 不是 Spring 的 `@Transactional`；它只管全局 TM 入口，本地数据库事务仍要 `@Transactional`（项目拆成 `OrderCreateTxService` 就是为此，见 06/07 篇）。

### 12.4 Spring Cloud Gateway（网关）

网关**没有**“路由注解”这回事：路由通常写在 `application.yml` 的 `spring.cloud.gateway.routes`；要编程式用 `@Bean RouteLocator`；全局过滤器就是实现 `GlobalFilter` 的 `@Component` Bean；限流用 `RequestRateLimiter` 工厂 + Redis。别背出“不存在的 @EnableGateway”。

---

## 十三、Spring Data

### 13.1 MongoDB（本项目在用）

| 注解 | 作用 | 项目锚点 |
|---|---|---|
| `@Document("chat_message_archive")` | 类 ↔ Mongo collection 映射 | `ai-cs-chat/.../history/mongo/ChatMessageArchiveDocument.java:17` |
| `@Id` | 文档主键（`org.springframework.data.annotation.Id`，不是 JPA 的 `@Id`） | `ChatMessageArchiveDocument.java:21` |
| `@Indexed` | 单字段索引 | `ChatMessageArchiveDocument.java:23` |
| `@CompoundIndex(name = ..., def = "{'sessionKey': 1, 'createdAt': -1}")` | 复合索引（`def` 是 JSON 字符串） | `ChatMessageArchiveDocument.java:18` |
| `@Field("name")` | 字段名映射 | — |
| `@TextIndexed` / `@GeoIndexed` | 全文 / 地理索引 | — |
| `@Version` | 乐观锁版本字段 | — |
| `@CreatedDate` / `@LastModifiedDate` / `@CreatedBy` / `@LastModifiedBy` | 审计字段（需 `@EnableMongoAuditing`） | — |
| `@EnableMongoRepositories` / `@EnableMongoAuditing` | 开启仓库 / 审计 | — |

### 13.2 通用 Spring Data 仓库、Spring Data JPA

| 注解 | 作用 |
|---|---|
| `@Query` | 自定义查询（JPA 用 JPQL/原生 SQL；Mongo 用 JSON 查询） |
| `@Modifying` | 声明 `@Query` 是 UPDATE/DELETE（JPA 要配合 `@Transactional`） |
| `@Param("name")` | 给 JPQL 命名参数（**MyBatis 也有同名 `@Param`，注意 import**） |
| `@Procedure` / `@Lock` / `@EntityGraph` | 存储过程 / 锁模式 / 抓取计划 |
| `@NoRepositoryBean` | 基类仓库接口，不创建代理 |
| `@EnableJpaRepositories` / `@EnableJpaAuditing` | 开启 JPA 仓库 / 审计 |
| `@RedisHash` / `@TimeToLive` | Redis 仓库的 Hash 映射 / 过期时间（`org.springframework.data.redis.core`） |

> 项目持久层主要用 **MyBatis-Plus**，不是 Spring Data JPA：`@TableName`、`@TableId`、`@TableField`、`@TableLogic` 都是 MyBatis-Plus 的（§十七），别记成 Spring 注解。

---

## 十四、Spring Security

| 注解 | 作用 | 关键属性 | 项目锚点 |
|---|---|---|---|
| `@EnableWebSecurity` | 开启 MVC 应用的 Web 安全配置 | — | —（项目用 `SecurityFilterChain` `@Bean`） |
| `@EnableWebFluxSecurity` | WebFlux 安全 | — | — |
| `@EnableMethodSecurity` | 开启方法级安全（`@PreAuthorize` 等的前提），替代已弃用的 `@EnableGlobalMethodSecurity` | `prePostEnabled`（默认 true）、`securedEnabled`、`jsr250Enabled` | `ai-cs-user/.../security/UserSecurityConfig.java:22` |
| `@PreAuthorize` | 调用前用 SpEL 判权限/身份 | 表达式：`hasRole('ADMIN')`、`hasAuthority(...)`、`authentication.name == #p0.toString()` | `ai-cs-user/.../controller/UserController.java:43` |
| `@PostAuthorize` | 调用后判（能看 `returnObject`） | — | — |
| `@PreFilter` / `@PostFilter` | 过滤集合参数 / 返回集合 | — | — |
| `@Secured` | 老式角色判断（需 `securedEnabled=true`） | — | — |
| `@RolesAllowed` | JSR-250 角色注解（需 `jsr250Enabled=true`） | — | — |
| `@AuthenticationPrincipal` | 注入 `UserDetails` / principal | — | — |
| `@CurrentSecurityContext` | 注入 `SecurityContext` | — | — |
| `@WithMockUser` / `@WithUserDetails` / `@WithAnonymousUser` | 测试时伪造认证用户 | — | — |

> 项目鉴权是两层：网关 `AuthFilter` 验 JWT，用户服务 `HeaderAuthenticationFilter` 设置 principal → `@EnableMethodSecurity` + `@PreAuthorize` 做方法级本人/管理员判断。注意 `#p0` / `#p1` 依赖 `-parameters` 编译参数（根 pom 已开 `maven.compiler.parameters=true`，否则只能 `#a0`）。

---

## 十五、其它 Spring 生态

### 15.1 Spring AI（本项目在用）

| 注解 | 作用 | 项目锚点 |
|---|---|---|
| `@Tool(description = "...")` | 把方法注册为模型可调用的工具（Function Calling） | `ai-cs-chat/.../service/OrderQueryService.java:37` |
| `@ToolParam(description = "...")` | 描述工具方法参数，帮模型填参 | `OrderQueryService.java:39` |

### 15.2 Spring StateMachine

本项目状态机是 `StateMachineBuilder` **编程式**构建（见 [12-订单状态机治理](12-订单状态机治理.md)），未用 `@EnableStateMachine` / `@EnableStateMachineFactory` / `@WithStateMachine` / `@OnTransition` 这一组注解。

### 15.3 Spring Retry（本项目未用）

`@EnableRetry`、`@Retryable(include/exclude/maxAttempts/backoff)`、`@Recover`、`@Backoff` —— Spring Retry 的声明式重试；本项目用 Resilience4j 的 `@Retry`，**两者同名不同包**，别混。

### 15.4 消息监听（Spring 生态）

| 注解 | 作用 | 项目锚点 |
|---|---|---|
| `@RocketMQMessageListener` | RocketMQ 消费者监听（`topic` / `consumerGroup` 等） | `ai-cs-knowledge/.../mq/KnowledgeSyncConsumer.java:34` |
| `@RocketMQTransactionListener` | RocketMQ 事务消息监听器（回查本地事务状态） | `ai-cs-pay/.../mq/PaySuccessTransactionListener.java:34` |
| `@KafkaListener` | Spring Kafka 消费监听 | — |
| `@RabbitListener` / `@JmsListener` | Spring AMQP / Spring JMS 监听 | — |

> Spring Cloud Stream 的 `@EnableBinding` / `@StreamListener` 已过时（3.x 起推荐函数式 Bean）；本项目消息用 RocketMQ 原生注解。

---

## 十六、高频坑 Top 20（一句话答案）

1. **`@Component` / `@Service` / `@Repository` / `@Controller` 区别**：都基于 `@Component`；语义分层不同，`@Repository` 多异常转译，`@Controller` 被 MVC 识别；`@Service` 无额外行为。
2. **`@Bean` vs `@Component`**：`@Bean` 用于第三方类/需要手工构造；`@Component` 用于自己写的类靠扫描。
3. **`@Autowired` vs `@Resource`**：`@Autowired` 按类型（可配 `@Qualifier`）；`@Resource` 先按名称后按类型（Jakarta）。
4. **构造器注入**：单构造器 `@Autowired` 可省；字段 `final`；循环依赖在启动时暴露而不是运行时。
5. **`@Configuration(proxyBeanMethods=false)`**：关闭 CGLIB，`@Bean` 方法互调不再走容器，**可能 new 两个对象**；只有不互调时才关。
6. **`@Transactional` 自调用**：`this.foo()` 不走代理 → 事务失效；解法是拆 Bean / 注入自身 / `AopContext.currentProxy()`。
7. **`@Transactional` 默认只回滚 `RuntimeException`/`Error`**：受检异常默认提交，写 `rollbackFor = Exception.class`。
8. **`@Transactional` + `@Async`**：不在同一线程，事务不传播；`@Async` 方法的 `@Transactional` 是新事务（如果由代理调用）。
9. **`@Cacheable` 自调用失效**：同 6；`condition` 看参数、`unless` 看结果，别写反。
10. **`@CacheEvict(beforeInvocation=true)`**：默认方法抛异常就不删缓存；要求"抛异常也删"才开。
11. **`@TransactionalEventListener` 默认 `AFTER_COMMIT`**：此阶段抛异常不能回滚；没有事务默认不执行，要 `fallbackExecution=true`。
12. **`@Async` 返回 void 的异常没人接**：配 `AsyncUncaughtExceptionHandler`；private/final/自调用不生效。
13. **`@Scheduled` 默认单线程**：一个慢任务拖全体；`fixedRate` 是开始到开始，`fixedDelay` 是结束到开始；多实例会重复跑。
14. **`@Valid` vs `@Validated`**：`@Valid` 是 Jakarta 标准，负责对象和级联校验且不能分组；`@Validated` 是 Spring 注解，支持分组。类级 `@Validated` 会让方法级校验走代理，Spring MVC 6.1+ 去掉它后通常走内置校验器，异常类型也会变化。
15. **`@RequestParam` vs `@PathVariable`**：前者 query/form，后者 URI 模板；都 `required=true` 默认，缺失 400。
16. **`@RequestBody` 只能读一次**：流式消息转换，不能重复读；表单用 `@RequestParam` / `@ModelAttribute`，混合上传用 `@RequestPart`。
17. **`@SpringBootApplication` = 三合一**：`@SpringBootConfiguration` + `@EnableAutoConfiguration` + `@ComponentScan`；自动配置靠 `AutoConfiguration.imports`。
18. **`@ConditionalOnMissingBean` 只能信自动配置**：条件是解析期求值，配置类顺序敏感；业务配置别依赖它。
19. **`@ConfigurationProperties` vs `@Value`**：前者批量/松散绑定/自动重绑，不用 `@RefreshScope`；后者必须 `@RefreshScope`，且 static/final/构造期字段不刷新。
20. **`@FeignClient` 同服务多客户端必须 `contextId`**；`@LoadBalanced` 只对 `RestTemplate`/`WebClient.Builder` 生效（Feign 自己有负载均衡，不需要它）。

---

## 十七、别认错：非 Spring 注解

| 来源 | 常见注解 | 提醒 |
|---|---|---|
| **Lombok** | `@Data`、`@Getter`、`@Setter`、`@Builder`、`@RequiredArgsConstructor`、`@NoArgsConstructor`、`@AllArgsConstructor`、`@Slf4j`、`@Accessors` | 编译期生成代码；不是 Spring，也不需要 Spring 容器 |
| **MyBatis / MyBatis-Plus** | `@Mapper`、`@MapperScan`、`@TableName`、`@TableId`、`@TableField`、`@TableLogic`、`@Select`、`@Param` | `@MapperScan` 来自 mybatis-spring；`@Mapper` 让 MyBatis 生成代理 |
| **SpringDoc / OpenAPI 3** | `@Tag`、`@Operation`、`@Parameter`、`@Schema` | 生成接口文档；`@Schema` 不是 Bean Validation，`@Parameter` 与 Spring 的 `@RequestParam` 无关 |
| **JUnit 5** | `@Test`、`@BeforeEach`、`@AfterEach`、`@BeforeAll`、`@AfterAll`、`@DisplayName`、`@ParameterizedTest`、`@ValueSource`、`@ExtendWith` | Spring 测试通过 `@SpringBootTest` 的元注解自动挂 `SpringExtension` |
| **Mockito** | `@Mock`、`@Spy`、`@InjectMocks`、`@Captor`、`@MockitoSettings` | 与 Spring 的 `@MockitoBean`（注册到容器）不同：`@Mock` 只是单测对象 |
| **Jackson** | `@JsonProperty`、`@JsonIgnore`、`@JsonIgnoreProperties`、`@JsonFormat`、`@JsonView` | JSON 序列化归 Jackson（Boot 4 默认 Jackson 3，注意包名 `tools.jackson`） |
| **Jakarta / JSR** | `@PostConstruct`、`@PreDestroy`、`@Resource`、`@Valid`、`@NotNull` 等约束、`@RolesAllowed` | 不是 Spring 造的，但 Spring 通过 BeanPostProcessor / MVC 适配支持，所以我们照样放进本表 |
| **Seata / Sentinel / Resilience4j** | `@GlobalTransactional`、`@SentinelResource`、`@CircuitBreaker`、`@Retry`、`@TimeLimiter` | Spring Cloud Alibaba / Spring Cloud CircuitBreaker 集成，不是 Spring Framework 本体（§12.3） |
| **XXL-Job** | `@XxlJob` | 调度平台注解，与 `@Scheduled` 双通道并存 |
| **Spring AI** | `@Tool`、`@ToolParam` | 属于 Spring AI 子项目（§15.1） |

---

## 十八、如何查全量注解

本文是"项目视角的全量"；要确认某个版本到底有几个注解，照下面的方法翻 jar：

```powershell
# 1) Maven 仓库里找 spring 相关 jar（以 spring-context 为例）
Get-ChildItem "$env:USERPROFILE\.m2\repository\org\springframework" -Directory |
    Where-Object Name -match '^spring-'

# 2) 下载 sources jar（IDE 里可点 Download Sources），解压后搜 @interface
Select-String -Path .\spring-context-7.*-sources\org\springframework\context\annotation\*.java -Pattern 'public @interface'

# 3) 只在包名里找 annotation 包
Get-ChildItem .\spring-web-7.*-sources\org\springframework\web -Directory -Recurse |
    Where-Object Name -match 'annotation' | Select-Object FullName
```

常用 Javadoc 入口：

- Spring Framework 注解总览（Javadoc 左侧包树）：<https://docs.spring.io/spring-framework/docs/current/javadoc-api/>
- Spring Boot 条件注解：<https://docs.spring.io/spring-boot/docs/current/api/>
- Spring Cloud OpenFeign：<https://docs.spring.io/spring-cloud-openfeign/reference/>
- Spring Data MongoDB：<https://docs.spring.io/spring-data/mongodb/reference/>

> Spring 家族有几十个子项目（Batch、Integration、Shell、AMQP…），不在本项目技术栈的没列——"全"的边界见文首。

---

## 十九、学习检查清单

- [ ] 能说出 5 个 stereotype 的区别，以及 `@Repository` / `@Controller` 的特别之处
- [ ] 会说 `@Autowired` 的候选解析顺序和构造器注入的好处
- [ ] 能解释 `@Configuration(proxyBeanMethods=true)` 为什么能保证单例
- [ ] 能背 AOP 五种通知和 `@Around` 的写法，解释自调用为什么失效
- [ ] 能背 `@Transactional` 七个传播行为、默认回滚规则和 7 个失效场景
- [ ] 能说 `@Cacheable` 的 `condition` vs `unless`，以及 `sync=true` 的意义
- [ ] 能画出 `TransactionPhase` 四种阶段（BEFORE_COMMIT / AFTER_COMMIT / AFTER_ROLLBACK / AFTER_COMPLETION）
- [ ] 能说 `@Async` / `@Scheduled` 的线程模型和单线程坑
- [ ] 能列出 MVC 的取参注解：`@RequestParam` `@PathVariable` `@RequestHeader` `@RequestBody` `@RequestPart` …
- [ ] 能说 `@Valid` vs `@Validated`、约束注解"null 合法"规则
- [ ] 能背 `@SpringBootApplication` 三件套和 5 个常用 `@ConditionalOn*`
- [ ] 能说 `@ConfigurationProperties` 与 `@Value` 的动态刷新差异
- [ ] 能说 `@FeignClient` 的 `contextId`、`@LoadBalanced` 的适用范围
- [ ] 能区分 `@Transactional` 与 Seata 的 `@GlobalTransactional`
- [ ] 能说清 `@MockitoBean` 和 Mockito `@Mock` 的区别
- [ ] 能判断一个注解是不是 Spring 的（见 §十七）

---

## 二十、关联文档

- [01-SpringBoot核心原理](01-SpringBoot核心原理.md)——启动类注解与分层
- [02-SpringCloud微服务架构](02-SpringCloud微服务架构.md)——Cloud 注解全景
- [03-Nacos注册与配置中心](03-Nacos注册与配置中心.md)——`@RefreshScope` 与动态刷新
- [04-SpringCloudGateway网关](04-SpringCloudGateway网关.md)——网关配置（无路由注解）
- [06-Seata分布式事务AT模式](06-Seata分布式事务AT模式.md)——`@GlobalTransactional`
- [09-SpringCache与事务领域事件](09-SpringCache与事务领域事件.md)——`@Cacheable`、`@TransactionalEventListener`
- [10-自定义Starter与自动装配](10-自定义Starter与自动装配.md)——`@AutoConfiguration`、`@ConditionalOn*`
- [12-订单状态机治理](12-订单状态机治理.md)——状态机与 `@Scheduled`/XXL-Job 双通道
- [14-分布式幂等设计](14-分布式幂等设计.md)——`@Aspect`/`@Around`/`@Idempotent`
- [15-SpringAOP与声明式事务原理](15-SpringAOP与声明式事务原理.md)——`@Transactional` 失效七查
- [16-IoC容器与Bean生命周期](16-IoC容器与Bean生命周期.md)——Bean 八步与条件注解
- [17-SpringMVC请求全链路与参数校验](17-SpringMVC请求全链路与参数校验.md)——MVC 九站与 `@Valid`
- [18-Spring面试专练与追问链](18-Spring面试专练与追问链.md)——面试追问

---

> **修订记录**：2026-12-23 新建——02 模块第 19 篇，Spring 注解速查大全。
