//go:build windows && amd64

package main

import (
	"os"
	"path/filepath"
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
	base, err := windows.KnownFolderPath(windows.FOLDERID_LocalAppData, 0)
	if err != nil {
		dialog(err.Error(), 16)
		os.Exit(1)
	}
	dir := filepath.Join(base, "Rivu-Dev")
	existing, err := checkRegistration(filepath.Join(dir, "host.json"))
	if err != nil {
		dialog(err.Error(), 16)
		os.Exit(1)
	}
	if existing && !remove {
		switch dialog("Rivu 本机组件已安装。请先暂停 Rivu，再选择操作。\n\n是：更新组件\n否：进入卸载确认\n取消：保持不变", 0x223) {
		case 6:
		case 7:
			remove = true
		default:
			return
		}
	} else if !remove && dialog("安装当前用户的 Rivu 本机组件？\n\n仅允许 Rivu 开发版读取支持的代理状态。不会安装浏览器扩展或修改系统代理。\n安装位置："+dir, 0x124) != 6 {
		return
	}
	if remove && dialog("移除 Rivu 本机组件及其通信注册？\n不会删除浏览器内保存的配置。", 0x124) != 6 {
		return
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
