package catalog

import (
	"context"
	"database/sql"
	"math/big"
	"time"

	"github.com/CosmoGao/rollbook/internal/auth"
)

type PlanFields struct {
	Category  string `json:"category"`
	PlannedOn string `json:"planned_on"`
	TargetQty int    `json:"target_qty"`
	UnitPrice string `json:"unit_price"`
	Currency  string `json:"currency"`
}

type Reservation struct {
	PartRev   int64  `json:"part_rev"`
	ID        string `json:"id"`
	PartID    string `json:"part_id"`
	State     string `json:"state"`
	MoveID    string `json:"move_id,omitempty"`
	UpdatedAt string `json:"updated_at"`
	Reason    string `json:"reason"`
}

type HardwarePlan struct {
	ID     string `json:"id"`
	Rev    int64  `json:"rev"`
	HostID string `json:"host_id"`
	PlanFields
	Reason       string        `json:"reason"`
	Cancelled    bool          `json:"cancelled"`
	Reservations []Reservation `json:"reservations"`
	KeepQty      int           `json:"keep_qty"`
	ReuseQty     int           `json:"reuse_qty"`
	Shortage     int           `json:"shortage"`
	Budget       string        `json:"budget,omitempty"`
}

type PlanHost struct {
	ID      string `json:"id"`
	Rev     int64  `json:"rev"`
	Name    string `json:"name"`
	Kind    string `json:"kind"`
	Status  string `json:"status"`
	Retired bool   `json:"retired"`
}

type HardwareReview struct {
	ID            string   `json:"id"`
	Name          string   `json:"name"`
	Category      string   `json:"category"`
	HostID        string   `json:"host_id,omitempty"`
	Expires       string   `json:"expires,omitempty"`
	Warranty      string   `json:"warranty"`
	ReplaceOn     string   `json:"replace_on,omitempty"`
	ReplaceReason string   `json:"replace_reason,omitempty"`
	ThisQuarter   bool     `json:"this_quarter"`
	Purchase      Purchase `json:"purchase"`
}

type QuarterlyList struct {
	AsOf      string            `json:"as_of"`
	Through   string            `json:"through"`
	Start     string            `json:"quarter_start"`
	End       string            `json:"quarter_end"`
	Hosts     []PlanHost        `json:"hosts"`
	Reviews   []HardwareReview  `json:"reviews"`
	Spares    []Part            `json:"spares"`
	Installed []Part            `json:"installed"`
	Plans     []HardwarePlan    `json:"plans"`
	Totals    map[string]string `json:"totals"`
	Unpriced  int               `json:"unpriced"`
}

func (l *QuarterlyList) review(r HardwareReview) {
	switch {
	case r.Expires == "":
		r.Warranty = "unknown"
	case r.Expires < l.AsOf:
		r.Warranty = "expired"
	case r.Expires <= l.Through:
		r.Warranty = "expiring_soon"
	default:
		r.Warranty = "in_warranty"
	}
	r.ThisQuarter = r.ReplaceOn >= l.Start && r.ReplaceOn <= l.End
	l.Reviews = append(l.Reviews, r)
}

const planSelect = `SELECT id,rev,host_id,category,planned_on,target_qty,unit_price,currency,reason,cancelled FROM hardware_plans`

func scanPlan(row interface{ Scan(...any) error }) (HardwarePlan, error) {
	var p HardwarePlan
	err := row.Scan(&p.ID, &p.Rev, &p.HostID, &p.Category, &p.PlannedOn, &p.TargetQty, &p.UnitPrice, &p.Currency, &p.Reason, &p.Cancelled)
	return p, err
}

func (p *HardwarePlan) loadUnits(ctx context.Context, tx *sql.Tx) error {
	rows, err := tx.QueryContext(ctx, `SELECT r.id,r.part_id,p.rev,r.state,coalesce(r.move_id,''),r.updated_at,r.reason
 FROM part_reservations r JOIN parts p ON p.id=r.part_id WHERE r.plan_id=? ORDER BY r.updated_at,r.id`, p.ID)
	if err != nil {
		return err
	}
	defer rows.Close()
	p.Reservations = []Reservation{}
	for rows.Next() {
		var r Reservation
		if err = rows.Scan(&r.ID, &r.PartID, &r.PartRev, &r.State, &r.MoveID, &r.UpdatedAt, &r.Reason); err != nil {
			return err
		}
		p.Reservations = append(p.Reservations, r)
		switch r.State {
		case "kept":
			p.KeepQty++
		case "active", "fulfilled":
			p.ReuseQty++
		}
	}
	if !p.Cancelled {
		p.Shortage = max(0, p.TargetQty-p.KeepQty-p.ReuseQty)
	}
	return rows.Err()
}

// 在同一个读事务中取清单和库存，筛选条件只影响候选，不改变采购合计。
func (q Query) Quarterly(ctx context.Context, user auth.Principal, asOf, category, term string) (QuarterlyList, error) {
	l := QuarterlyList{Hosts: []PlanHost{}, Reviews: []HardwareReview{}, Plans: []HardwarePlan{}, Installed: []Part{}, Spares: []Part{}, Totals: map[string]string{}}
	if err := auth.Authorize(user, auth.View, ""); err != nil {
		return l, err
	}
	if asOf == "" {
		asOf = time.Now().Format(time.DateOnly)
	}
	if !validDay(asOf) {
		return l, ErrInvalid
	}
	day, _ := time.Parse(time.DateOnly, asOf)
	start := time.Date(day.Year(), (day.Month()-1)/3*3+1, 1, 0, 0, 0, 0, time.UTC)
	l.AsOf = asOf
	l.Through = day.AddDate(0, 0, 90).Format(time.DateOnly)
	if day.AddDate(0, 0, 90).Year() > 9999 {
		l.Through = "9999-12-31"
	}
	l.Start = start.Format(time.DateOnly)
	l.End = start.AddDate(0, 3, -1).Format(time.DateOnly)
	tx, err := q.Service.Store.DB.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return l, err
	}
	defer tx.Rollback()
	rows, err := tx.QueryContext(ctx, `SELECT h.id,o.rev,o.name,h.kind,o.status,r.id IS NOT NULL,m.data_json FROM hosts h
 JOIN objects o ON o.id=h.id LEFT JOIN host_retirements r ON r.id=h.id LEFT JOIN monitors m ON m.id=h.id ORDER BY o.name,h.id`)
	if err != nil {
		return l, err
	}
	defer rows.Close()
	for rows.Next() {
		var h PlanHost
		var raw []byte
		if err = rows.Scan(&h.ID, &h.Rev, &h.Name, &h.Kind, &h.Status, &h.Retired, &raw); err != nil {
			return l, err
		}
		if h.Kind == "显示器" {
			m, expires, e := decodeMonitor(raw)
			if e != nil {
				return l, e
			}
			l.review(HardwareReview{ID: h.ID, Name: h.Name, Category: "monitor", Expires: expires, ReplaceOn: m.ReplaceOn, ReplaceReason: m.ReplaceReason, Purchase: m.Purchase})
		} else if !physical(h.Kind) {
			continue
		}
		l.Hosts = append(l.Hosts, h)
	}
	if err = rows.Err(); err != nil {
		return l, err
	}
	rows, err = tx.QueryContext(ctx, partSelect+" ORDER BY p.id")
	if err != nil {
		return l, err
	}
	defer rows.Close()
	match := partMatcher(term)
	for rows.Next() {
		p, e := scanPart(rows)
		if e != nil {
			return l, e
		}
		d := p.Data
		l.review(HardwareReview{ID: p.ID, Name: d.Model, Category: d.Category, HostID: p.HostID, Expires: p.Expires, ReplaceOn: d.ReplaceOn, ReplaceReason: d.ReplaceReason, Purchase: p.Purchase})
		if d.State == "idle" && p.ReservedFor == "" && (category == "" || category == d.Category) && match(p) {
			l.Spares = append(l.Spares, p)
		}
		if d.State == "installed" {
			l.Installed = append(l.Installed, p)
		}
	}
	if err = rows.Err(); err != nil {
		return l, err
	}
	rows, err = tx.QueryContext(ctx, planSelect+" WHERE planned_on BETWEEN ? AND ? ORDER BY planned_on,id", l.Start, l.End)
	if err != nil {
		return l, err
	}
	defer rows.Close()
	for rows.Next() {
		p, e := scanPlan(rows)
		if e != nil {
			return l, e
		}
		l.Plans = append(l.Plans, p)
	}
	if err = rows.Err(); err != nil {
		return l, err
	}
	sums := map[string]*big.Rat{}
	for i := range l.Plans {
		p := &l.Plans[i]
		if err = p.loadUnits(ctx, tx); err != nil {
			return l, err
		}
		if p.Shortage == 0 {
			p.Budget = "0.00"
			continue
		}
		if p.UnitPrice == "" {
			l.Unpriced++
			continue
		}
		price, ok := new(big.Rat).SetString(p.UnitPrice)
		if !ok {
			return l, ErrInvalid
		}
		price.Mul(price, big.NewRat(int64(p.Shortage), 1))
		p.Budget = price.FloatString(2)
		if sums[p.Currency] == nil {
			sums[p.Currency] = new(big.Rat)
		}
		sums[p.Currency].Add(sums[p.Currency], price)
	}
	for c, v := range sums {
		l.Totals[c] = v.FloatString(2)
	}
	return l, tx.Commit()
}
