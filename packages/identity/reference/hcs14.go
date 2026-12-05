// Regenerate the local fixture using the pinned official Go SDK. See docs/HCS14.md.
package main

import (
	"encoding/json"
	"fmt"
	"os"

	"github.com/hashgraph-online/standards-sdk-go/pkg/hcs14"
)

func main() {
	var data hcs14.CanonicalAgentData
	if err := json.NewDecoder(os.Stdin).Decode(&data); err != nil {
		panic(err)
	}
	uaid, err := hcs14.CreateUAIDAID(data, hcs14.RoutingParams{UID: "adversary", Proto: data.Protocol}, true)
	if err != nil {
		panic(err)
	}
	fmt.Println(uaid)
}
