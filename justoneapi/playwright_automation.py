import asyncio
import random
import string
import csv
import re
import sys
import argparse
from datetime import datetime
from playwright.async_api import async_playwright

async def generate_random_email():
    """生成随机8位数字字母组合的邮箱地址"""
    chars = string.ascii_letters + string.digits
    random_string = ''.join(random.choice(chars) for _ in range(8))
    return f"{random_string}@diming.useruno.com"

async def save_to_csv(email, api_token):
    """保存邮箱和API token到CSV文件"""
    filename = 'api_tokens.csv'

    # 检查文件是否存在，如果不存在则创建并写入表头
    sequence = 1
    try:
        with open(filename, 'r', encoding='utf-8') as f:
            lines = f.readlines()
            if len(lines) > 1:  # 有表头和数据
                # 获取最后一行的序列号
                last_line = lines[-1].strip()
                if last_line:
                    sequence = int(last_line.split(',')[0]) + 1
    except FileNotFoundError:
        # 文件不存在，创建表头
        with open(filename, 'w', newline='', encoding='utf-8') as f:
            writer = csv.writer(f)
            writer.writerow(['序列', '电子邮件', 'token', 'epoch'])

    # 追加新数据
    with open(filename, 'a', newline='', encoding='utf-8') as f:
        writer = csv.writer(f)
        writer.writerow([sequence, email, api_token, 1])

    print(f"数据已保存到 {filename}，序列号: {sequence}")
    return sequence

async def single_register_task(task_id=1, semaphore=None, start_delay=0):
    if semaphore:
        async with semaphore:
            return await _execute_single_task(task_id, start_delay)
    else:
        return await _execute_single_task(task_id, start_delay)

async def _execute_single_task(task_id, start_delay=0):
    # 添加启动延迟
    if start_delay > 0:
        print(f"[任务 {task_id}] 等待 {start_delay//60:.0f}分{start_delay%60:.0f}秒后开始执行...")
        await asyncio.sleep(start_delay)

    print(f"[任务 {task_id}] 开始执行...")
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=False)
        context = await browser.new_context()
        page = await context.new_page()

        try:
            # 生成随机邮箱
            random_email = await generate_random_email()
            print(f"[任务 {task_id}] 使用邮箱: {random_email}")

            # 步骤1: 访问justoneapi.com注册页面
            print(f"[任务 {task_id}] 访问 justoneapi.com 注册页面...")
            await page.goto("https://justoneapi.com/register")
            await page.wait_for_load_state("networkidle")

            # 查找并填写邮箱输入框
            email_selectors = [
                'input[type="email"]',
                'input[name*="email"]',
                'input[placeholder*="email"]',
                'input[id*="email"]'
            ]

            email_input = None
            for selector in email_selectors:
                try:
                    email_input = await page.wait_for_selector(selector, timeout=3000)
                    if email_input:
                        break
                except:
                    continue

            if email_input:
                await email_input.fill(random_email)
                print(f"[任务 {task_id}] 已填入邮箱: {random_email}")

                # 点击登记/注册按钮
                register_selectors = [
                    'button[type="submit"]',
                    'input[type="submit"]',
                    'button:has-text("登记")',
                    'button:has-text("注册")',
                    'button:has-text("Register")',
                    'button:has-text("Sign up")',
                    'button:has-text("确定")',
                    'button:has-text("提交")',
                    'button:has-text("Submit")',
                    'button:has-text("OK")',
                    'input[value*="登记"]',
                    'input[value*="注册"]',
                    'input[value*="Register"]',
                    'input[value*="Sign up"]',
                    'input[value*="确定"]',
                    'input[value*="提交"]',
                    'input[value*="Submit"]',
                    '.submit-btn',
                    '.register-btn',
                    '.btn-primary',
                    '.btn-submit',
                    'form button',
                    'form input[type="button"]'
                ]

                register_button = None
                for selector in register_selectors:
                    try:
                        register_button = await page.wait_for_selector(selector, timeout=3000)
                        if register_button:
                            print(f"[任务 {task_id}] 找到注册按钮，使用选择器: {selector}")
                            break
                    except:
                        continue

                # 如果没找到按钮，尝试调试页面上的所有按钮
                if not register_button:
                    print(f"[任务 {task_id}] 未找到注册按钮，正在分析页面按钮...")
                    try:
                        # 获取页面上所有的按钮和输入框
                        all_buttons = await page.query_selector_all('button, input[type="submit"], input[type="button"]')
                        print(f"[任务 {task_id}] 页面上找到 {len(all_buttons)} 个按钮/输入框:")

                        for i, btn in enumerate(all_buttons[:10]):  # 只显示前10个
                            try:
                                text = await btn.inner_text()
                                value = await btn.get_attribute('value')
                                btn_type = await btn.get_attribute('type')
                                class_name = await btn.get_attribute('class')
                                print(f"  {i+1}. 文本:'{text}' 值:'{value}' 类型:'{btn_type}' 类名:'{class_name}'")
                            except:
                                print(f"  {i+1}. 无法读取按钮信息")

                        # 尝试点击第一个看起来像提交按钮的元素
                        if all_buttons:
                            register_button = all_buttons[0]
                            print(f"[任务 {task_id}] 尝试点击第一个按钮")

                    except Exception as debug_error:
                        print(f"[任务 {task_id}] 调试按钮时出错: {debug_error}")

                if register_button:
                    await register_button.click()
                    print(f"[任务 {task_id}] 已点击注册按钮")
                    await page.wait_for_load_state("networkidle")

                    # 等待10秒再进入邮箱页面
                    print(f"[任务 {task_id}] 等待10秒...")
                    await asyncio.sleep(10)
                else:
                    print(f"[任务 {task_id}] 仍未找到注册按钮，跳过点击步骤")
            else:
                print(f"[任务 {task_id}] 未找到邮箱输入框")

            # 步骤2: 访问邮箱登录页面
            print(f"[任务 {task_id}] 访问 mail.hostuno.com 登录页面...")
            await page.goto("https://mail.hostuno.com/?_task=logout&_token=zyppxTfdHIxpIo2qP8OQv5IKe0CcKEZ2")
            await page.wait_for_load_state("networkidle")

            # 使用固定的邮箱账号登录
            # host_email = "shenyang@diming.edu.kg"
            host_username = "shenyang@diming.edu.kg"
            host_password = "Yyyy0000"

            # 查找并填写用户名输入框
            username_selectors = [
                'input[name="username"]',
                'input[name="_user"]',
                'input[id*="username"]',
                'input[type="text"]'
            ]

            username_input = None
            for selector in username_selectors:
                try:
                    username_input = await page.wait_for_selector(selector, timeout=3000)
                    if username_input:
                        break
                except:
                    continue

            if username_input:
                await username_input.fill(host_username)
                print(f"[任务 {task_id}] 已填入用户名: {host_username}")

            # 查找并填写密码输入框
            password_selectors = [
                'input[name="password"]',
                'input[name="_pass"]',
                'input[type="password"]'
            ]

            password_input = None
            for selector in password_selectors:
                try:
                    password_input = await page.wait_for_selector(selector, timeout=3000)
                    if password_input:
                        break
                except:
                    continue

            if password_input:
                await password_input.fill(host_password)
                print(f"[任务 {task_id}] 已填入密码")

            # 查找并点击登录按钮
            login_selectors = [
                'button[type="submit"]',
                'input[type="submit"]',
                'button:has-text("Login")',
                'button:has-text("登录")',
                'input[value*="Login"]',
                'input[value*="登录"]'
            ]

            login_button = None
            for selector in login_selectors:
                try:
                    login_button = await page.wait_for_selector(selector, timeout=3000)
                    if login_button:
                        break
                except:
                    continue

            if login_button:
                await login_button.click()
                print(f"[任务 {task_id}] 已点击登录按钮")
                await page.wait_for_load_state("networkidle")
                print(f"[任务 {task_id}] 登录完成")

            # 步骤3: 刷新邮件等待新邮件
            print(f"[任务 {task_id}] 开始刷新邮件...")

            # 刷新3次，每次间隔10秒
            for i in range(3):
                print(f"[任务 {task_id}] 第 {i+1} 次刷新...")

                # 查找刷新按钮并点击
                refresh_selectors = [
                    'button[title*="Refresh"]',
                    'button[title*="刷新"]',
                    'a[title*="Refresh"]',
                    'a[title*="刷新"]',
                    '.button.refresh',
                    '#rcmbtn107'
                ]

                refreshed = False
                for selector in refresh_selectors:
                    try:
                        refresh_button = await page.wait_for_selector(selector, timeout=2000)
                        if refresh_button:
                            await refresh_button.click()
                            print(f"[任务 {task_id}] 已刷新邮件")
                            refreshed = True
                            break
                    except:
                        continue

                if not refreshed:
                    # 如果找不到刷新按钮，尝试刷新整个页面
                    await page.reload()
                    print(f"[任务 {task_id}] 已刷新页面")

                # 等待10秒再进行下一次刷新
                if i < 2:  # 最后一次不需要等待
                    print(f"[任务 {task_id}] 等待10秒...")
                    await asyncio.sleep(10)

            # 点击第一个邮件进入详情页面
            print(f"[任务 {task_id}] 查找并点击第一个邮件...")

            # 等待邮件列表加载完成
            await asyncio.sleep(2)

            # 查找第一个Just One API邮件
            just_one_api_selectors = [
                'tr:has-text("Just One API"):first',
                'tr:has-text("Register Successful"):first',
                'tbody tr:first-child',
                '.messagelist tr:first-child'
            ]

            first_email = None
            for selector in just_one_api_selectors:
                try:
                    first_email = await page.wait_for_selector(selector, timeout=3000)
                    if first_email:
                        print(f"[任务 {task_id}] 找到邮件，使用选择器: {selector}")
                        break
                except:
                    continue

            if first_email:
                # 双击或点击邮件主题打开邮件详情
                await first_email.dblclick()
                print(f"[任务 {task_id}] 已双击第一个邮件")
                await page.wait_for_load_state("networkidle")
                await asyncio.sleep(3)

                # 检查是否成功打开邮件详情，如果还在列表页面，尝试其他方法
                current_text = await page.inner_text('body')
                if "Thank you for registering" not in current_text:
                    print(f"[任务 {task_id}] 双击没有打开邮件详情，尝试点击主题链接...")

                    # 查找邮件主题链接
                    subject_selectors = [
                        'a:has-text("Register Successful")',
                        'td:has-text("Register Successful") a',
                        '.subject a'
                    ]

                    for selector in subject_selectors:
                        try:
                            subject_link = await page.wait_for_selector(selector, timeout=2000)
                            if subject_link:
                                await subject_link.click()
                                print(f"[任务 {task_id}] 点击了主题链接: {selector}")
                                await page.wait_for_load_state("networkidle")
                                await asyncio.sleep(3)
                                break
                        except:
                            continue

            else:
                print(f"[任务 {task_id}] 未找到邮件")

            # 步骤4: 直接找"Thank you for registering. Your API token is:"下面一行
            print(f"[任务 {task_id}] 直接提取API token...")

            api_token = None

            try:
                # 获取整个页面的文本内容
                page_text = await page.inner_text('body')
                print(f"[任务 {task_id}] 页面文本内容（前800字符）:")
                print(page_text[:800])

                # 按行分割文本
                lines = page_text.split('\n')

                # 直接查找"Thank you for registering. Your API token is:"
                for i, line in enumerate(lines):
                    line_clean = line.strip()
                    if "thank you for registering" in line_clean.lower() and "your api token is" in line_clean.lower():
                        print(f"[任务 {task_id}] 找到目标行: {line_clean}")

                        # 取下一行作为token
                        if i + 1 < len(lines):
                            next_line = lines[i + 1].strip()
                            if len(next_line) > 0:  # 不是空行
                                api_token = next_line
                                print(f"[任务 {task_id}] 找到下一行token: {api_token}")
                                break

                        # 如果下一行是空的，再看下下一行
                        if not api_token and i + 2 < len(lines):
                            next_next_line = lines[i + 2].strip()
                            if len(next_next_line) > 0:
                                api_token = next_next_line
                                print(f"[任务 {task_id}] 找到下下一行token: {api_token}")
                                break

                # 如果还没找到，打印所有行供调试
                if not api_token:
                    print(f"[任务 {task_id}] 未找到token，打印所有行:")
                    for i, line in enumerate(lines):
                        if line.strip():  # 只打印非空行
                            print(f"[任务 {task_id}] 第{i}行: '{line.strip()}'")

            except Exception as e:
                print(f"[任务 {task_id}] 提取失败: {e}")

            final_email = random_email
            final_token = api_token if api_token else "未找到Token"

            print(f"\n[任务 {task_id}] 最终提取结果:")
            print(f"[任务 {task_id}] 随机邮箱: {final_email}")
            print(f"[任务 {task_id}] API Token: {final_token}")

            # 步骤5: 保存到CSV文件
            sequence = await save_to_csv(final_email, final_token)

            print(f"[任务 {task_id}] 任务完成！")
            return {
                'task_id': task_id,
                'email': final_email,
                'token': final_token,
                'sequence': sequence,
                'success': api_token is not None and api_token != "未找到Token"
            }

        except Exception as error:
            print(f"[任务 {task_id}] 发生错误: {error}")
            return {
                'task_id': task_id,
                'email': None,
                'token': None,
                'sequence': None,
                'success': False,
                'error': str(error)
            }

        finally:
            await browser.close()

async def batch_register(total_count, batch_size=5):
    """批量执行注册任务，支持并发控制"""
    print(f"开始批量注册，总数：{total_count}，每批并发数：{batch_size}")

    # 创建信号量控制并发数
    semaphore = asyncio.Semaphore(batch_size)

    # 计算需要执行的轮数
    rounds = (total_count + batch_size - 1) // batch_size

    all_results = []
    success_count = 0
    failed_count = 0

    for round_num in range(rounds):
        # 计算当前轮的任务数量
        start_id = round_num * batch_size + 1
        end_id = min((round_num + 1) * batch_size, total_count)
        current_batch_size = end_id - start_id + 1

        print(f"\n=== 第 {round_num + 1}/{rounds} 轮执行 ===")
        print(f"任务ID范围：{start_id} - {end_id} (共{current_batch_size}个任务)")

        # 创建当前轮的任务列表
        tasks = []
        for i, task_id in enumerate(range(start_id, end_id + 1)):
            # 计算启动延迟：第一个任务立即执行，后续任务每个延迟60秒
            delay_seconds = i * 60  # 0, 60, 120, 180, 240 秒
            task = single_register_task(task_id, semaphore, delay_seconds)
            tasks.append(task)

            if delay_seconds > 0:
                print(f"任务 {task_id} 将延迟 {delay_seconds//60}分钟后启动")

        # 并发执行当前轮的所有任务
        try:
            round_results = await asyncio.gather(*tasks, return_exceptions=True)

            # 处理当前轮的结果
            for result in round_results:
                if isinstance(result, Exception):
                    print(f"任务执行异常: {result}")
                    failed_count += 1
                elif isinstance(result, dict):
                    all_results.append(result)
                    if result.get('success', False):
                        success_count += 1
                        print(f"[任务 {result['task_id']}] 成功获取token: {result['token']}")
                    else:
                        failed_count += 1
                        print(f"[任务 {result['task_id']}] 失败: {result.get('error', '未知错误')}")

        except Exception as e:
            print(f"第 {round_num + 1} 轮执行出现异常: {e}")
            failed_count += current_batch_size

        # 轮次间暂停，考虑到当前批次的最后一个任务有延迟
        if round_num < rounds - 1:
            # 当前批次最后一个任务的延迟时间 + 额外间隔
            last_task_delay = (current_batch_size - 1) * 60
            additional_wait = 120  # 额外等待2分钟
            total_wait = last_task_delay + additional_wait

            print(f"第 {round_num + 1} 轮已启动所有任务")
            print(f"下一轮将在约 {total_wait//60}分钟后开始（等待当前批次完成）")

    # 输出最终统计结果
    print(f"\n=== 批量注册完成 ===")
    print(f"总任务数：{total_count}")
    print(f"成功数量：{success_count}")
    print(f"失败数量：{failed_count}")
    print(f"成功率：{success_count/total_count*100:.1f}%")

    return {
        'total': total_count,
        'success': success_count,
        'failed': failed_count,
        'results': all_results
    }

def main():
    """主函数，处理命令行参数"""
    parser = argparse.ArgumentParser(description='批量注册justoneapi账户并获取API tokens')
    parser.add_argument('count', type=int, help='需要获取的API token数量')
    parser.add_argument('--batch-size', type=int, default=5, help='每批并发执行的任务数量 (默认: 5)')

    args = parser.parse_args()

    if args.count <= 0:
        print("错误：数量必须大于0")
        sys.exit(1)

    if args.batch_size <= 0 or args.batch_size > 10:
        print("错误：批次大小必须在1-10之间")
        sys.exit(1)

    print(f"准备获取 {args.count} 个API tokens，每批并发数：{args.batch_size}")

    # 运行批量注册
    try:
        result = asyncio.run(batch_register(args.count, args.batch_size))

        if result['success'] > 0:
            print(f"\n成功获取了 {result['success']} 个有效的API tokens")
            print("详细信息已保存到 api_tokens.csv 文件中")
        else:
            print("没有成功获取任何API token")

    except KeyboardInterrupt:
        print("\n用户中断执行")
        sys.exit(1)
    except Exception as e:
        print(f"程序执行出错: {e}")
        sys.exit(1)

if __name__ == "__main__":
    main()