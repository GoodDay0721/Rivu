//go:build windows && amd64

package main

import (
	"os"
	"time"

	"golang.org/x/sys/windows"
)

func dialog(text string, flags uint32) int32 {
	s, _ := windows.UTF16PtrFromString(text)
	title, _ := windows.UTF16PtrFromString("Rivu · Windows 预览版")
	result, _ := windows.MessageBox(0, s, title, flags)
	return result
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == origin {
		tick := time.NewTicker(time.Second)
		defer tick.Stop()
		serve(os.Stdin, os.Stdout, readProxy, tick.C)
		return
	}
	// Reject other browser origins, including extra launch flags.
	if len(os.Args) > 2 {
		os.Exit(2)
	}
	command := ""
	if len(os.Args) == 2 {
		command = os.Args[1]
	}
	if command != "" && command != "--remove" {
		os.Exit(2)
	}
	remove := command == "--remove"
	{
		msg := "安装或更新当前用户的 Rivu 本机组件？\n\n仅 Rivu 开发版能读取支持的代理状态。不会安装浏览器扩展或修改系统代理。\n安装位置：%LOCALAPPDATA%\\Rivu-Dev"
		if remove {
			msg = "请先暂停 Rivu。移除本机组件及其通信注册？\n不会删除浏览器内保存的配置。"
		}
		if dialog(msg, 0x124) != 6 {
			return
		}
	}
	if err := install(remove); err != nil {
		dialog("操作失败。请先暂停 Rivu 并检查注册和目录。\n"+err.Error(), 16)
		os.Exit(1)
	}
	{
		msg := "已安装 Rivu 本机组件。请在独立的 Edge 测试配置中加载 extension 目录，打开设置并选择自动识别。"
		if remove {
			msg = "已移除 Rivu 本机组件。"
		}
		dialog(msg, 64)
	}
}
