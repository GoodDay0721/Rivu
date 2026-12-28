// Rivu's host publishes only read-only proxy snapshots. No URL or page data.
package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"io"
	"strconv"
	"strings"
	"time"
	"unicode"
)

const (
	version  = 1
	hostName = "io.github.goodday0721.rivu_dev"
	origin   = "chrome-extension://bjnpegckepbnjppipgalmghbopibmoje/"
	maxBody  = 900000
)

type snapshot struct {
	Version int       `json:"v"`
	Kind    string    `json:"kind"`
	Adapter string    `json:"adapter,omitempty"`
	Port    int       `json:"port,omitempty"`
	Bypass  *[]string `json:"bypass,omitempty"`
	Reason  string    `json:"reason,omitempty"`
}

func unsupported(reason string) snapshot {
	return snapshot{Version: version, Kind: "unsupported", Reason: reason}
}

func classify(server, exceptions string, automatic bool, owns func(int) bool) snapshot {
	if automatic {
		return unsupported("automatic")
	}
	if server == "" {
		return snapshot{Version: version, Kind: "off"}
	}
	digits, ok := strings.CutPrefix(server, "127.0.0.1:")
	n, err := strconv.Atoi(digits)
	if !ok || err != nil || n < 1 || n > 65535 || strconv.Itoa(n) != digits {
		return unsupported("topology")
	}
	if !owns(n) {
		return unsupported("listener")
	}
	bypass := make([]string, 0)
	for _, part := range strings.Split(exceptions, ";") {
		item := strings.TrimSpace(part)
		if item == "" {
			continue
		}
		if len(bypass) >= 512 || len(item) > 512 || strings.ContainsAny(item, ",@?#\\") ||
			strings.IndexFunc(item, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }) >= 0 {
			return unsupported("exceptions")
		}
		bypass = append(bypass, item)
	}
	// Always include all original exceptions, including when a profile is already covered.
	return snapshot{Version: version, Kind: "active", Adapter: "boostnet", Port: n, Bypass: &bypass}
}

func frame(s snapshot) []byte {
	body, err := json.Marshal(s)
	if err != nil || len(body) > maxBody {
		body, _ = json.Marshal(unsupported("exceptions"))
	}
	return append(binary.LittleEndian.AppendUint32(nil, uint32(len(body))), body...)
}

func serve(in io.Reader, out io.Writer, read func() snapshot, tick <-chan time.Time) {
	done := make(chan struct{})
	go func() {
		var one [1]byte
		_, _ = in.Read(one[:])
		close(done)
	}()
	var previous []byte
	for {
		data := frame(read())
		if !bytes.Equal(data, previous) {
			if n, err := out.Write(data); err != nil || n != len(data) {
				return
			}
			previous = data
		}
		select {
		case <-done:
			return
		case _, ok := <-tick:
			if !ok {
				return
			}
		}
	}
}
