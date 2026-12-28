//go:build windows && amd64

// Windows 11 x64 adapter, based on GoodDay0721/ZJU-Edge's WinINET approach.
// Read settings and TCP ownership, never modify the OS proxy or connect to it.
package main

import (
	"encoding/binary"
	"path/filepath"
	"strings"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	currentIE  = windows.NewLazySystemDLL("winhttp.dll").NewProc("WinHttpGetIEProxyConfigForCurrentUser")
	globalFree = windows.NewLazySystemDLL("kernel32.dll").NewProc("GlobalFree")
	tcpTable   = windows.NewLazySystemDLL("iphlpapi.dll").NewProc("GetExtendedTcpTable")
)

type ieConfig struct {
	AutoDetect                 int32
	Script, Server, Exceptions *uint16
}

func readProxy() snapshot {
	var settings ieConfig
	ok, _, _ := currentIE.Call(uintptr(unsafe.Pointer(&settings)))
	if ok == 0 {
		return unsupported("read")
	}
	for _, p := range []*uint16{settings.Script, settings.Server, settings.Exceptions} {
		if p != nil {
			defer globalFree.Call(uintptr(unsafe.Pointer(p)))
		}
	}
	return classify(windows.UTF16PtrToString(settings.Server),
		windows.UTF16PtrToString(settings.Exceptions),
		settings.AutoDetect != 0 || windows.UTF16PtrToString(settings.Script) != "", boostListener)
}

func boostProcess(pid uint32) bool {
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return false
	}
	defer windows.CloseHandle(h)
	name := make([]uint16, 32768)
	length := uint32(len(name))
	if windows.QueryFullProcessImageName(h, 0, &name[0], &length) != nil {
		return false
	}
	return strings.EqualFold(filepath.Base(windows.UTF16ToString(name[:length])), "BoostNetCore.exe")
}

// MIB_TCPTABLE_OWNER_PID. A dual-stack-only or ambiguous listener is not
// assumed to own IPv4 loopback. The executable name is not a signature check.
func matchingPID(table []byte, port int, known func(uint32) bool) bool {
	const rowSize = 24
	if len(table) < 4 {
		return false
	}
	count := int(binary.LittleEndian.Uint32(table))
	if count > (len(table)-4)/rowSize {
		return false
	}
	found := false
	for i := 0; i < count; i++ {
		r := table[4+i*rowSize : 4+(i+1)*rowSize]
		if int(binary.BigEndian.Uint16(r[8:10])) != port {
			continue
		}
		addr := binary.BigEndian.Uint32(r[4:8])
		if addr != 0 && addr != 0x7f000001 {
			continue
		}
		if !known(binary.LittleEndian.Uint32(r[20:24])) {
			return false
		}
		found = true
	}
	return found
}

func boostListener(port int) bool {
	const ownerPIDListener = 3
	size := uint32(16384)
	for i := 0; i < 3 && size >= 4 && size <= 16<<20; i++ {
		data := make([]byte, size)
		status, _, _ := tcpTable.Call(uintptr(unsafe.Pointer(&data[0])), uintptr(unsafe.Pointer(&size)), 0,
			windows.AF_INET, ownerPIDListener, 0)
		if status == uintptr(windows.ERROR_INSUFFICIENT_BUFFER) {
			continue
		}
		return status == 0 && matchingPID(data, port, boostProcess)
	}
	return false
}
