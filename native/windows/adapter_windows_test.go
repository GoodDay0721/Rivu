//go:build windows && amd64

package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestReadOnlyContract(t *testing.T) {
	local := "127.0.0.1:12345"
	yes := func(p int) bool { return p == 12345 }
	tests := []struct {
		addr, exceptions string
		automatic        bool
		want, reason     string
	}{
		{local, "", false, "active", ""},
		{local, "zju.edu.cn;*.zju.edu.cn;localhost", false, "active", ""},
		{local, "", true, "unsupported", "automatic"},
		{"", "", false, "off", ""},
		{"127.0.0.1:77", "", false, "unsupported", "listener"},
		{"127.0.0.1:012345", "", false, "unsupported", "topology"},
		{"127.0.0.1:65536", "", false, "unsupported", "topology"},
		{"remote.example.org:12345", "", false, "unsupported", "topology"},
		{"http=127.0.0.1:12345", "", false, "unsupported", "topology"},
		{local, "x;y @z", false, "unsupported", "exceptions"},
		{local, strings.Repeat("a;", 513), false, "unsupported", "exceptions"},
		{local, strings.Repeat("a", 513), false, "unsupported", "exceptions"},
	}
	for i, x := range tests {
		got := classify(x.addr, x.exceptions, x.automatic, yes)
		if got.Kind != x.want || got.Reason != x.reason || got.Version != 1 {
			t.Fatal(i, got.Kind, got.Reason)
		}
		message := frame(got)
		if int(binary.LittleEndian.Uint32(message)) != len(message)-4 {
			t.Fatal("bad length")
		}
		var roundtrip snapshot
		if json.Unmarshal(message[4:], &roundtrip) != nil || !reflect.DeepEqual(roundtrip, got) {
			t.Fatal("frame mismatch")
		}
		if x.want != "active" && (got.Port != 0 || got.Bypass != nil) {
			t.Fatal("partial state")
		}
		if x.want == "active" && (got.Bypass == nil || strings.Join(*got.Bypass, ";") != x.exceptions) {
			t.Fatal("missing exceptions")
		}
	}
}

func TestSharedFixture(t *testing.T) {
	b, err := os.ReadFile("../../tests/fixtures/snapshots.json")
	if err != nil {
		t.Fatal(err)
	}
	var examples []struct{ Raw snapshot }
	if err = json.Unmarshal(b, &examples); err != nil {
		t.Fatal(err)
	}
	got := classify("127.0.0.1:18765", "localhost;*.example.org;10.*;172.2*;<local>", false, func(int) bool { return true })
	if !reflect.DeepEqual(got, examples[0].Raw) {
		t.Fatal("v1 fixture changed")
	}
}

func TestListener(t *testing.T) {
	known := func(pid uint32) bool { return pid == 42 }
	row := make([]byte, 24)
	binary.BigEndian.PutUint32(row[4:], 0x7f000001)
	binary.BigEndian.PutUint16(row[8:], 9876)
	binary.LittleEndian.PutUint32(row[20:], 42)
	data := append([]byte{1, 0, 0, 0}, row...)
	if !matchingPID(data, 9876, known) || matchingPID(data, 9877, known) || matchingPID(data[:20], 9876, known) {
		t.Fatal("port or bounds")
	}
	conflict := append(bytes.Clone(data), row...)
	conflict[0] = 2
	conflict[48] = 43
	if matchingPID(conflict, 9876, known) {
		t.Fatal("ambiguous listener accepted")
	}
	data[8] = 10
	if matchingPID(data, 9876, known) {
		t.Fatal("remote interface accepted")
	}
	binary.BigEndian.PutUint32(data[8:], 0)
	if !matchingPID(data, 9876, known) {
		t.Fatal("wildcard listener missed")
	}
}

func TestFramingChanges(t *testing.T) {
	in, w := io.Pipe()
	defer w.Close()
	ticks := make(chan time.Time, 2)
	ticks <- time.Now()
	ticks <- time.Now()
	close(ticks)
	var output bytes.Buffer
	i := 0
	start := snapshot{Version: 1, Kind: "off"}
	changed := unsupported("read")
	serve(in, &output, func() snapshot {
		i++
		if i > 2 {
			return changed
		}
		return start
	}, ticks)
	if !bytes.Equal(output.Bytes(), append(frame(start), frame(changed)...)) {
		t.Fatal("expected exactly two frames")
	}
	huge := []string{strings.Repeat("x", maxBody)}
	if !bytes.Equal(frame(snapshot{Bypass: &huge}), frame(unsupported("exceptions"))) {
		t.Fatal("limit")
	}
}

func TestInstallerBoundaries(t *testing.T) {
	tmp := t.TempDir()
	path := filepath.Join(tmp, "Rivu-Host.exe")
	if _, err := inspect(tmp, false); err != foreign {
		t.Fatal("accepted directory as file")
	}
	if err := replace(path, []byte("first")); err != nil {
		t.Fatal(err)
	}
	if err := replace(path, []byte("second")); err != nil {
		t.Fatal(err)
	}
	data, _ := os.ReadFile(path)
	if string(data) != "second" {
		t.Fatal("update failed")
	}
	var m struct {
		Name, Path string
		Origins    []string `json:"allowed_origins"`
	}
	if err := json.Unmarshal(hostManifest(path), &m); err != nil || m.Name != hostName || m.Path != path || !reflect.DeepEqual(m.Origins, []string{origin}) {
		t.Fatal("registration")
	}
}
