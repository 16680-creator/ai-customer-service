# 05 Spring Security（过滤器链 / 认证 / 授权）

> 目标：把 `@PreAuthorize("hasRole('ADMIN')")` 这类"一行注解"拆到具体的过滤器与方法拦截器。
> 版本基线：`spring-security@7.2.0`

## 学习目标

<!-- VISUAL:BEGIN sec-roadmap -->
![图解：Spring Security 7.2 安全防线全景](../assets/images/05-security/00-spring-security-roadmap.png)

> **🖼️ 一图看懂（对照图中模块阅读）**：Spring Security 7.2 已彻底告别旧版 `WebSecurityConfigurerAdapter` 与投票器，整套安全体系清晰地拆为「Web 过滤器链防线」与「AOP 方法级安全防线」两条线。

- **Web 层防线（01）**：`DelegatingFilterProxy` → `FilterChainProxy` → 命中首条 `SecurityFilterChain`，在进入 `DispatcherServlet` 前完成认证（`ProviderManager`）与 URL 授权。
- **方法级防线（02）**：基于 `spring-security-core` 内置的 AOP 代理拦截器（`@PreAuthorize`/`@PostAuthorize`），通过 SpEL 实现到单条业务数据级的精细权限校验。

> 💡 **读码先记这一句**：记住边界：过滤器链层抛的 401/403 归 `ExceptionTranslationFilter` 管，方法级代理抛的 403 会进入 MVC 层！

<!-- VISUAL:END sec-roadmap -->


- 知道安全能力本质是 **一条 Servlet Filter 链**（`springSecurityFilterChain`）。
- 能讲清 `AuthenticationManager` → `ProviderManager` → `AuthenticationProvider` 的认证流程。
- 能说清 `AuthorizationFilter` 与 `@PreAuthorize`（方法级）分别在什么时候执行、谁先谁后。
- 知道 6/7 的 `SecurityFilterChain` 多链匹配（`securityMatcher`）与 5.x 的 `WebSecurityConfigurerAdapter` 的差别。

## 文章顺序

```mermaid
flowchart TD
  A["01-01 FilterChainProxy 与过滤器链"] --> B["01-02 认证流程 AuthenticationManager"]
  B --> C["01-03 Session 与 SecurityContext 保存"]
  C --> D["02-01 AuthorizationFilter 与 AuthorizationManager"]
  D --> E["02-02 方法级安全 @PreAuthorize"]
```

> 读图说明：`A → B` 是"进门先认证"，`C → D` 是"有身份再谈权限"；`D → E` 只在方法被调用时才触发，所以能看到"接口能进但方法报 403"的现象。

## 子目录

| 目录 | 内容 | 学完能做到 |
| --- | --- | --- |
| `01-过滤器链与认证` | `DelegatingFilterProxy`、`FilterChainProxy`、`ProviderManager`、`UserDetailsService` | 排查"为什么一直 302 到登录页" |
| `02-授权与方法级安全` | `AuthorizationManager`、`@EnableMethodSecurity`、`AuthorizationAdvisor` | 设计 RBAC 与数据权限 |

## 依赖关系

- 前置：`01-Spring框架/04-SpringMVC`（Servlet 过滤链）、`01-Spring框架/02-AOP`（方法级安全靠 AOP）。
- 后续：`06-SpringAI` 的工具调用确认也复用"授权"思路。

## 学习检查点

- [ ] 能列出默认过滤器链里至少 8 个过滤器的顺序与作用。
- [ ] 能解释 `SecurityContextHolder` 的三种策略（`MODE_THREADLOCAL` / `INHERITABLETHREADLOCAL` / `MODE_GLOBAL`）。
- [ ] 能说清 `AuthenticationManager` 的 `ProviderManager` 如何按 `supports()` 选 Provider。
- [ ] 能解释为什么 `@PreAuthorize` 在同类自调用时失效。
