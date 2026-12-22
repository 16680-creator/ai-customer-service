# 反射、动态代理与 SPI

> 这一篇是"框架为什么能工作"的底层三件套。来源：
> [00-学习路线总览/04-Java基础补全开发计划](../00-学习路线总览/04-Java基础补全开发计划.md) P4。
> 对应项目：`ai-cs-common/src/main/resources/META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports`
> （自定义 Starter 已落地，见 [02-Spring微服务/10](../02-Spring微服务/10-自定义Starter与自动装配.md)）、
> MyBatis-Plus 的 Mapper 接口、父 POM `annotationProcessorPaths`（Lombok + MapStruct）。

---

<!-- VISUAL:BEGIN java-06-reflection-proxy-spi -->
![图解：类加载双亲委派、反射、动态代理与 SPI 扩展机制](assets/images/01-reflection-proxy-spi.png)

> **🖼️ 一图看懂（对照图中模块阅读）**：这一篇打通了看懂 Spring、MyBatis、Boot 的全部前置底层：类怎么进 JVM、反射怎么在运行时改字段、代理怎么包一层，以及 SPI 如何实现“解耦发现”。
>
> 🟢 **第一次读、觉得太深?** 直接跳到下面的「**〇、先用大白话搞懂这三样是什么**」,用三个生活类比建立直觉后再回来读源码细节。

- **双亲委派**：加载类时先层层向上委托父加载器，防止核心 `java.lang.String` 被篡改；SPI（如 JDBC Driver）通过线程上下文类加载器打破委派实现逆向加载。
- **动态代理二选一**：JDK Proxy 基于接口生成 `$Proxy` 调 `InvocationHandler`（MyBatis Mapper、Feign）；CGLIB 基于 ASM 生成子类重写方法（Spring Boot 默认 AOP）。
- **SPI 思想演进**：JDK `ServiceLoader` 扫 `META-INF/services/接口全名` → Spring Boot 演进为 `META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports`，核心都是「面向接口编程 + 约定配置文件自动发现」！

> 💡 **核心记忆点**：反射虽然万能但有安全校验与拆装箱开销，框架（如 Spring `AutowiredAnnotationBeanPostProcessor`）都在启动期把反射扫描结果缓存下来，运行期极少重复扫！

<!-- VISUAL:END java-06-reflection-proxy-spi -->

---

## 〇、先用大白话搞懂这三样是什么（零基础入口，必读）

> 别一上来背"双亲委派五阶段"。先弄明白**反射、代理、SPI 各自解决了什么现实问题**,
> 后面所有底层细节都是在解释"它为什么能做到"。三个类比记牢即可:

| 概念 | 一句话本质 | 生活类比 |
|------|-----------|---------|
| **反射** | 程序**运行时**才去"看/改"一个类长什么样(字段、方法、造对象),而不是写代码时就定死 | 不看说明书,直接拆开机器现场操作;或"凭身份证号调档案" |
| **动态代理** | 不改动原对象,**包一层壳**,在调用它方法的前后偷偷加逻辑 | 明星的**经纪人**:想找明星(原对象)得先过经纪人(代理),经纪人顺手谈钱、挡采访 |
| **SPI** | 先定好接口,把"有哪些实现"写在**约定位置的配置文件**里,运行时自动扫描加载 | **插线板/USB**:规定了接口形状,谁都能造符合的插头插上来就能用 |

### 0.1 反射:代码"写死" vs "运行时按名字操作"

平时我们是**编译时就明确知道**要调谁的:

```java
User u = new User();      // 写死:我就是要 new 一个 User
u.setName("张三");         // 写死:我就是要调 setName
```

但如果**类型是运行时才知道的**(比如 Spring 读到配置文件里写了个类名 `com.x.User`,
它编译时根本不知道有 User 这个类),就得靠反射——**给你一个字符串名字,运行时把对象造出来、方法调起来**:

```java
Class<?> c = Class.forName("com.x.User");   // 只有"名字",运行时才加载这个类
Object u = c.getDeclaredConstructor().newInstance();  // 运行时 new 出来
Method m = c.getMethod("setName", String.class);      // 运行时找到 setName 方法
m.invoke(u, "张三");                         // 运行时调用它
```

> **为什么框架离不开反射**:Spring 要在运行时把你在配置文件/注解里写的类名变成真正的对象、
> MyBatis 要把结果集字段填进你的实体——**它写代码时根本不知道你会用哪些类**,只能靠反射"运行时按名字操作"。
> 这就是标题说的"框架为什么能工作"。

### 0.2 动态代理:不碰原代码,也能给它"加戏"

需求:很多方法都想"调用前打日志、调用后算耗时",但**不想改每个方法本身**。
做法:**造一个假对象(代理)冒充真对象**,别人以为在调真对象,其实先走到代理,代理顺手加逻辑再转给真对象。

```
调用方 ──调 proxy.xxx()──▶ 【代理:先记时间 → 调真对象 xxx() → 打印耗时】──▶ 真对象
```

明星/经纪人:`粉丝想找明星签名` → 实际先接触**经纪人(代理)** → 经纪人安排好了再让明星上。
你给经纪人提要求(加日志、加事务、校验权限),明星本人(原类)**一个字都不用改**。

> **为什么框架离不开代理**:Spring 的 `@Transactional`、`@Cacheable`、`@PreAuthorize`,
> MyBatis 的 Mapper 接口"没有实现类却能调用"——**都是代理在中间挡了一层**,在方法前后偷偷做事务/缓存/权限/翻译SQL。
> 后面 §三 讲两种造代理的方式(JDK Proxy / CGLIB),§五 用 20 行代码手搓一个。

### 0.3 SPI:约定一个位置,实现者"自助上架"

问题:框架作者写好接口,但**具体实现是别人(不同 jar)提供的**,框架怎么在不认识对方的情况下找到它们?

做法:**双方约好一个规矩**——实现方把"我的实现类叫什么名字"写进一个固定路径的文件里:

```
你的 jar:
  META-INF/services/com.x.RuleProvider      ← 固定路径,文件名=接口全名
  文件内容: com.vendor.ARuleProvider         ← 你有哪些实现,一行一个
框架方:
  ServiceLoader.load(RuleProvider.class)     ← 扫这个路径,自动把所有实现加载进来
```

框架**不需要 import 任何具体实现**,只要扫约定目录就能"发现"所有插件式实现。

> **为什么框架离不开 SPI**:JDBC 驱动、Spring Boot 自动装配都是这个套路——
> 你在 pom 里加了 MySQL 驱动 jar,驱动 jar 里就带了一个 `META-INF/services/...Driver` 文件,
> `DriverManager` 启动时扫描它自动注册,**所以你不用手写 `Class.forName(...)`**。
> 后面 §四 讲它怎么演进成 Spring Boot 的 `AutoConfiguration.imports`。

> ✅ **读到这里的正确姿势**:上面三个类比理解了,再往下看 §一~§四 的"底层机制"就不会晕——
> 因为那些讲的正是"反射/代理/SPI 各自是怎么实现的、有什么坑"。

---

## 一、类加载：从字节码到 Class 对象

### 1.1 五个阶段

```
加载 → 验证 → 准备 → 解析 → 初始化
```

| 阶段 | 干什么 | 面试考点 |
|------|--------|----------|
| 加载 | 读 .class 字节流 → 方法区类元数据 + 堆中 Class 对象 | Class 对象是反射入口 |
| 验证 | 字节码合法性、安全检查 | — |
| 准备 | 静态变量分配内存并赋**零值** | `static int a = 1` 此刻 a=0；`static final int a=1` 常量在此直接赋值 |
| 解析 | 符号引用 → 直接引用 | 可延迟（懒解析） |
| 初始化 | 执行 `<clinit>()`（静态变量赋值 + static 块） | **线程安全**（JVM 加锁）；`Class.forName` 触发，`ClassLoader.loadClass` 不触发 |

**触发初始化的六个时机**（主动引用）：new / getstatic / putstatic / invokestatic、
反射调用、初始化子类先初始化父类、main 所在类。数组定义、引用 final 常量、
通过子类引用父类静态字段都**不触发**（被动引用）。

### 1.2 双亲委派模型

```
应用程序类加载器 Application（classpath，你的业务类）
        ↑ 委派
平台类加载器 Platform（JDK 9+，原 Ext）
        ↑ 委派
启动类加载器 Bootstrap（C++，java.* 核心类）
```

**流程**：收到加载请求 → 先逐级向上委派 → 父加载器找不到才自己加载。
**为什么**：① 安全——你自己写个 `java.lang.String` 也不会被加载（核心类永远
由 Bootstrap 加载）；② 唯一性——同一个类只会被加载一次。

**何时打破**（面试必答三个场景）：
1. **SPI/JDBC**：`java.sql.DriverManager` 在 Bootstrap 里，但要加载 classpath 的
   厂商驱动（Bootstrap 看不见）→ 用 `Thread.currentThread().getContextClassLoader()`
   线程上下文类加载器**反向**委派
2. **Tomcat/Osgi 隔离**：WebappClassLoader 先自己加载 WEB-INF/classes，
   实现应用间类隔离与热部署
3. **热加载**（如 JRebel）：重新读字节码 + 新类加载器实例替换旧 Class

---

## 二、反射：Spring 的一切基础

```java
// 三种获取 Class 的方式（初始化行为不同！）
Class<?> c1 = Class.forName("com.aics.order.entity.CartItem"); // 触发初始化
Class<?> c2 = CartItem.class;                                  // 不触发
Class<?> c3 = cartItem.getClass();                             // 不触发（运行时实际类型）

// 常用操作
Constructor<?> ctor = c1.getDeclaredConstructor();   // getDeclared* 含私有；getXxx 只含 public
ctor.setAccessible(true);                            // 绕过 private 检查（SecurityManager 下受限）
Object obj = ctor.newInstance();

Method m = c1.getDeclaredMethod("setQuantity", int.class);
m.invoke(obj, 3);

Field f = c1.getDeclaredField("productPrice");
f.setAccessible(true);
```

**性能与替代**：反射调用无法被 JIT 正常内联，且有参数装箱/数组封装开销
（JVM 会生成 `GeneratedMethodAccessorN` 字节码优化，第 ~15 次调用后切换）。
现代框架逐步转向 **MethodHandle / VarHandle**（类型校验前移到创建时、
更接近字节码性能），但 Spring 的 `@Autowired`、MyBatis 的结果映射、
Jackson 的字段访问，核心机制仍然是反射。

**实践要点**：高频路径的 `Method/Field` 要**缓存**（放进 static final Map），
不要每次反射解析——这也是本项目各框架封装里常见的手法。

---

## 三、动态代理：JDK Proxy vs CGLIB

### 3.1 JDK 动态代理（基于接口）

`Proxy.newProxyInstance(...)` 是 `java.lang.reflect.Proxy` 提供的静态工厂方法。它接收接口数组和 `InvocationHandler`，在运行时动态生成一个实现这些接口的代理类，并返回代理实例：

```java
public static Object newProxyInstance(
    ClassLoader loader,
    Class<?>[] interfaces,
    InvocationHandler h
)
```

```java
public class LogHandler implements InvocationHandler {
    private final Object target;
    public LogHandler(Object target) { this.target = target; }

    @Override
    public Object invoke(Object proxy, Method method, Object[] args) throws Throwable {
        long start = System.nanoTime();
        try {
            return method.invoke(target, args);    // 反射调用真实方法
        } catch (InvocationTargetException e) {
            throw e.getCause();                    // 解包，保留业务原异常
        } finally {
            long costMs = (System.nanoTime() - start) / 1_000_000;
            System.out.println(method.getName() + " 耗时 " + costMs + "ms");
        }
    }
}

ClassLoader loader = OrderService.class.getClassLoader();
OrderService proxy = (OrderService) Proxy.newProxyInstance(
    loader, new Class<?>[]{OrderService.class}, new LogHandler(new OrderServiceImpl()));
// JVM 运行时生成 $Proxy0 extends Proxy implements OrderService
```

以 `proxy.createOrder(...)` 为例，调用链路是：

```text
proxy.createOrder(...)
  → 运行时生成的 $Proxy0.createOrder(...)
  → LogHandler.invoke(proxy, method, args)
  → method.invoke(target, args)
  → OrderServiceImpl.createOrder(...)
```

拆开看三个参数：

- **`loader`**：定义代理类所用的类加载器，必须能看见 `OrderService`，通常直接取 `OrderService.class.getClassLoader()`。
- **`OrderService.class`**：代理要实现的接口列表。JDK 动态代理只暴露接口中声明的方法，因此 `proxy` 要转型为 `OrderService` 使用。
- **`LogHandler`**：拦截所有接口方法调用，再通过 `method.invoke(target, args)` 转交真实的 `OrderServiceImpl`。

两个实践细节：`method.invoke` 会把目标方法抛出的异常包进 `InvocationTargetException`，不解包的话，代理层可能再把它包成 `UndeclaredThrowableException`；耗时日志放在 `finally` 中，方法抛异常时也能记录。计时使用 `System.nanoTime()`，不受系统时钟调整影响。

限制：**只能代理接口的方法**（$Proxy0 已继承 Proxy，Java 单继承）。

### 3.2 CGLIB（基于子类）

- 用 ASM 生成**目标类的子类**，覆写方法插回调（`MethodInterceptor`）
- 限制：**final 类/final 方法无法代理**（不能被继承/覆写）；private 方法不拦截
- `FastClass` 机制：给方法建索引直接调用，避开反射

### 3.3 与 Spring 的关系（面试高频）

| 框架行为 | 用哪个代理 |
|----------|-----------|
| Spring AOP | Boot 2.x 起 `proxyTargetClass` 默认 true → **默认 CGLIB**；有接口且显式配置时 JDK Proxy |
| `@Transactional` | AOP 代理 → 这就是**同类自调用事务失效**的根因（this 不走代理） |
| MyBatis Mapper | **JDK Proxy**（MapperProxy implements InvocationHandler）——接口没有实现类，代理补位 |
| Feign 客户端 | 同 MyBatis：接口 + 动态代理，方法调用翻译成 HTTP 请求 |

> 一个闭环理解：**代理 = AOP 的实现手段**。状态机、事务、Security `@PreAuthorize`、
> 缓存注解，在本项目里全部是"注解 + 代理拦截"生效的——
> 看到注解不生效，第一反应查：①是不是同类自调用绕过了代理；②方法是不是 private/final。

---

## 四、SPI：从 META-INF/services 到 AutoConfiguration.imports

### 4.1 JDK 原生 SPI

```
约定：接口 FQCN 同名文件放进 META-INF/services/，内容为实现类 FQCN（可多个）
```

```java
// 加载方（框架）：
ServiceLoader<RuleProvider> loader = ServiceLoader.load(RuleProvider.class);
for (RuleProvider p : loader) { providers.add(p); }   // 反射实例化实现类（需无参构造）
```

- **JDBC 就是 SPI**：DriverManager（Bootstrap 加载）通过上下文类加载器 +
  ServiceLoader 加载各厂商驱动，驱动 jar 里都有
  `META-INF/services/java.sql.Driver`（MySQL 驱动 4.0 后免 `Class.forName` 的原因）
- 不足：一次性全量实例化、无按名取用、无依赖注入 → 所以有 Dubbo SPI 等增强

### 4.2 Spring 的演进（和本项目直接相关）

```
JDK SPI (META-INF/services)                    通用、原生
  ↓ 自动发现思想
Spring spring.factories                        Boot ≤2.6 主力（2.7 起弃用）
  ↓ 拆成独立约定文件
AutoConfiguration.imports                      Boot 2.7 引入，3.0+ 标准；本项目 Boot 4.2.0 ✅
```

`ai-cs-common/src/main/resources/META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports`
当前按一行一个全限定类名的格式登记了 6 个候选自动配置类：

| 自动配置类 | 负责能力 | 主要生效条件 |
|---|---|---|
| `CommonWebAutoConfiguration` | 全局异常处理 | Servlet Web 应用，且容器中没有 `GlobalExceptionHandler` |
| `MinioAutoConfiguration` | MinIO 客户端与文件存储服务 | classpath 有 `MinioClient`，且没有自定义对应 Bean |
| `EmbeddingAutoConfig` | 默认本地哈希向量模型 | `aics.ai.embedding.provider=local`（缺省生效），且没有自定义 `EmbeddingModel` |
| `IdempotentAutoConfiguration` | 幂等切面 | classpath 有 `StringRedisTemplate`，`aics.idempotent.enabled` 未关闭，且没有自定义切面 Bean |
| `MessagePublisherAutoConfiguration` | 消息发布器 | 按 `aics.mq.type` 选择 RocketMQ 或 Kafka，并检查对应模板与自定义 Bean |
| `Jackson2AutoConfiguration` | 兼容 Jackson 2 的 `ObjectMapper` | classpath 有 Jackson 2，且容器中没有自定义 `ObjectMapper` |

Spring Boot 启动后的装配链路是：

```text
@SpringBootApplication 内含 @EnableAutoConfiguration
  → AutoConfigurationImportSelector 扫描各 jar 的 imports 文件
  → 合并候选配置类并处理去重、排除项
  → 按 @ConditionalOnClass / @ConditionalOnProperty / @ConditionalOnWebApplication 等条件筛选
  → 注册生效的配置类与 @Bean 定义
  → Spring 创建配置类和 Bean 实例，放入 IoC 容器
```

**一句话讲透**：自动装配 = "imports 文件登记候选配置类 + 条件装配筛选 + Spring 注册并实例化 Bean"，
本项目的自定义 Starter 就是亲手把这条链路走了一遍（
[02-Spring微服务/10](../02-Spring微服务/10-自定义Starter与自动装配.md)）。

### 4.3 两条注解路线对比

| | 运行时注解 + 反射 | 编译期注解处理器 |
|---|---|---|
| 代表 | Spring `@Component`、Jackson | Lombok、MapStruct |
| 时机 | 运行时读注解、反射调用 | javac 编译期生成代码 |
| 代价 | 运行时开销、启动慢 | 编译期一次成本，运行时零开销 |
| 本项目 | `@PreAuthorize`、`@Cacheable` | 父 POM annotationProcessorPaths |

---

## 五、动手实践 1：20 行「迷你 MyBatis」（JDK Proxy + 反射）

理解"MyBatis 为什么接口没有实现类也能跑"——先定义注解：

```java
@Retention(RetentionPolicy.RUNTIME)      // 运行时可读（编译期注解反射读不到）
@Target(ElementType.METHOD)
public @interface Sql {
    String value();                      // 简化：直接写 SQL
}
```

Mapper 接口与代理工厂：

```java
public interface UserMapper {
    @Sql("select * from t_user where id = ?")
    String selectById(Long id);
}

public class MiniMapperFactory {
    @SuppressWarnings("unchecked")
    public static <T> T create(Class<T> mapperInterface) {
        return (T) Proxy.newProxyInstance(
            mapperInterface.getClassLoader(),
            new Class<?>[]{mapperInterface},
            (proxy, method, args) -> {
                Sql sql = method.getAnnotation(Sql.class);   // 反射读方法注解
                if (sql == null) throw new IllegalStateException("缺少 @Sql: " + method);
                // 真实 MyBatis 在这里：解析 SQL → 参数绑定 → 执行 → 结果集反射映射
                System.out.println("执行 SQL: " + sql.value() + " 参数: " + Arrays.toString(args));
                return "[模拟结果] " + method.getName();
            });
    }
}

// 使用（与 UserMapper userMapper = sqlSession.getMapper(UserMapper.class) 同构）
UserMapper mapper = MiniMapperFactory.create(UserMapper.class);
mapper.selectById(1L);   // 打印：执行 SQL: select * from t_user where id = ? 参数: [1]
```

这段代码覆盖了：**运行时注解 + 反射 + JDK 动态代理**三个考点，
和 MyBatis `MapperProxy`、Feign 客户端的工作方式同构。

---

## 六、动手实践 2：给 RuleProvider 做 SPI 化

chat 已有两个实现（本项目现场）：

```java
public interface RuleProvider { ... }                       // 策略接口
@org.springframework.stereotype.Component
public class StaticRuleProvider implements RuleProvider { ... }   // Spring 管理
```

对比三种装配方式（这是"选型思维"的练习）：

| 方式 | 写法 | 适用 |
|------|------|------|
| 现状：Spring 组件扫描 | `@Component` + 构造器注入 `List<RuleProvider>` | 实现都在本服务内 ✅ 本项目够用 |
| JDK SPI | `META-INF/services/com.aics.chat.agent.tool.RuleProvider` | 实现在外部 jar、由 jar 自带注册 |
| Spring Factories/imports | 配置类里 `@Bean` 列出实现 | 需要条件装配/依赖注入的扩展点 |

> 结论写进代码注释：单服务内的策略模式用 Spring 注入 List 即可；
> SPI 的真正价值是**跨 jar 的扩展点契约**（驱动、插件）。学习阶段可在
> common 建一个 ServiceLoader 示例验证机制，不必替换现有实现。

---

## 七、高频面试题（含参考答案）

**Q1：什么是双亲委派？为什么需要？什么时候打破？**
A：加载请求先逐级委派给父加载器，父加载器无法完成才自己加载。目的：核心类
（java.*）永远由 Bootstrap 加载，保证安全（自定义 java.lang.String 无效）与类的
唯一性（避免重复加载）。打破场景：SPI/JDBC 用线程上下文类加载器反向加载实现类；
Tomcat 为应用隔离与热部署让 WebappClassLoader 优先自加载；模块化/热替换框架。

**Q2：类加载的五个阶段？static 变量在哪个阶段赋值？**
A：加载→验证→准备→解析→初始化。准备阶段赋零值（int=0），初始化阶段执行
`<clinit>` 赋真实值（static 块 + 静态变量赋值语句合并）；`static final` 编译期常量
在准备阶段就赋值。`<clinit>` 由 JVM 保证线程安全（这就是"静态单例无并发问题"
的原因）。

**Q3：反射为什么慢？怎么优化？**
A：方法查找、安全检查、参数装箱、无法内联等运行时开销。优化：缓存 Method/Field
（static final）；`setAccessible(true)` 跳过检查；热点路径换 MethodHandle/VarHandle
或生成的字节码（LamdbaMetafactory）。JVM 对反射有 GeneratedMethodAccessor 优化，
但首次阈值（默认 15 次）前仍慢。

**Q4：JDK 动态代理和 CGLIB 的区别？Spring AOP 默认用哪个？**
A：JDK Proxy 基于接口（生成的类继承 Proxy 实现 target 接口），无接口不能用；
CGLIB 生成子类（ASM 字节码），final 类/方法不可代理，private 不拦截。
Spring Boot 2.x 起默认 `proxyTargetClass=true` 即 CGLIB，统一避免"有无接口行为
不一致"的问题。

**Q5：为什么 @Transactional 同类自调用会失效？**
A：事务由 AOP 代理实现，`this.method()` 是对象内部调用，不经过代理对象的
拦截器链，事务通知自然不生效。解法：拆到另一个 Bean、或注入自身代理
（`AopContext.currentProxy()`，需 exposeProxy=true）。

**Q6：MyBatis 的 Mapper 为什么只要接口就能用？**
A：`sqlSession.getMapper()` 返回 `MapperProxy`（InvocationHandler）的 JDK 动态
代理；方法调用被转发到 MapperMethod，它解析方法上的注解/XML 找到 SQL，
参数经反射绑定后执行，结果集再反射映射到实体。本项目 chat 的 11 个 FeignClient
是同一机制：接口方法 → 代理 → HTTP 请求。

**Q7：SPI 是什么？JDBC 和它什么关系？**
A：Service Provider Interface，JDK 内置的服务发现：接口 + `META-INF/services/接口FQCN`
文件列出实现类，`ServiceLoader` 反射实例化。JDBC 4.0 起 DriverManager 用 SPI
自动发现驱动（驱动 jar 里有 `META-INF/services/java.sql.Driver`），所以不再需要
手动 `Class.forName("com.mysql...")`。DriverManager 在 Bootstrap 类加载器中无法
看见 classpath 的驱动，靠**线程上下文类加载器**打破双亲委派完成加载。

**Q8：Spring Boot 自动装配的原理？（结合本项目 Starter 说）**
A：`@SpringBootApplication` 内含 `@EnableAutoConfiguration`。启动时
`AutoConfigurationImportSelector` 扫描所有 jar 的
`META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports`。
Boot 2.7 引入该文件并弃用 `spring.factories` 里的自动配置入口，Boot 3.0+ 以 imports
为标准，本项目使用 Boot 4.2.0。候选配置类经过排除项去重以及
`@ConditionalOnClass/@ConditionalOnProperty/@ConditionalOnWebApplication/
@ConditionalOnMissingBean` 等条件筛选后，生效的配置类与 `@Bean` 定义被注册，
再由 Spring 创建实例并放入 IoC 容器。本项目 `ai-cs-common` 通过 imports 登记了
Web、MinIO、Embedding、幂等、消息发布器、Jackson 2 共 6 个自动配置类。

**Q9：编译期注解和运行时注解的区别？各自代表？**
A：编译期注解由注解处理器（JSR 269）在 javac 阶段生成/修改代码，运行零开销，
代表 Lombok（修改 AST）、MapStruct（生成 Impl）；运行时注解 `@Retention(RUNTIME)`
配合反射在运行时读取，灵活但有开销，代表 Spring 全家桶。判断依据：功能能否在
"知道全部类型信息"的编译期完成——能则编译期做（更安全更快）。

**Q10：Lombok 的 @Data 有什么坑？**
A：① `@EqualsAndHashCode` 默认不调用父类属性，继承场景要 `callSuper=true`；
② 和 JPA/MyBatis 实体混用时 equals/hashCode 基于可变字段会破坏 Set/Map 语义；
③ `@Builder` 不带全参构造会与 `@NoArgsConstructor` 冲突，字段默认值要
`@Builder.Default` 否则被置零；④ `@AllArgsConstructor` 顺序按字段声明，重构字段
顺序会悄悄改变构造器签名。

---

## 八、学习检查清单

- [ ] **（入口）** 能用"凭名字造对象 / 经纪人加戏 / USB 插线板"三个类比,各讲清反射/代理/SPI 是干嘛的
- [ ] 说出类加载五阶段与 `<clinit>` 的线程安全性
- [ ] 背出双亲委派的定义、两个目的、三个打破场景
- [ ] 现场写出 20 行迷你 MyBatis（注解 + 反射 + JDK Proxy）
- [ ] 讲清自动装配链路：imports 文件 → 反射实例化 → 条件装配 → Bean
- [ ] 说得出 @Transactional 自调用失效与 Mapper 代理的原理

## 九、后续实践（对照 04 计划 P4 任务）

1. 把迷你 MyBatis 扩展成"注解 SQL + 参数绑定 + 打印执行计划"的独立示例类
2. （可选）在 common 建一个 ServiceLoader 扩展点验证 SPI，与 Spring 注入对比取舍
3. 用反射读一遍 common 的 imports 文件并画出"文件 → Bean"链路图

---

## 下一步

→ [07-IO模型与Netty基础](./07-IO模型与Netty基础.md)
