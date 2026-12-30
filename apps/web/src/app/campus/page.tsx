'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import {
  fetchCampusSnapshot,
  postCampusJson,
  type HostelAllocationView,
  type HostelRoomView,
  type TransportPassView,
  type TransportRouteView,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function CampusPage() {
  const { session } = useAuth();
  const isAdmin = session?.portal === 'admin';

  const [tab, setTab] = useState<'hostel' | 'transport'>('hostel');
  const [rooms, setRooms] = useState<HostelRoomView[]>([]);
  const [allocations, setAllocations] = useState<HostelAllocationView[]>([]);
  const [routes, setRoutes] = useState<TransportRouteView[]>([]);
  const [passes, setPasses] = useState<TransportPassView[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Admin forms
  const [blockName, setBlockName] = useState('A');
  const [roomNumber, setRoomNumber] = useState('');
  const [roomCap, setRoomCap] = useState('2');
  const [roomFee, setRoomFee] = useState('650000');

  const [routeCode, setRouteCode] = useState('');
  const [routeName, setRouteName] = useState('');
  const [routeCap, setRouteCap] = useState('40');
  const [routeFare, setRouteFare] = useState('450000');

  const [allocRoomId, setAllocRoomId] = useState('');
  const [allocEmail, setAllocEmail] = useState('');
  const [allocName, setAllocName] = useState('');

  const [passRouteId, setPassRouteId] = useState('');
  const [passEmail, setPassEmail] = useState('');
  const [passName, setPassName] = useState('');
  const [passStop, setPassStop] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchCampusSnapshot();
    if (res.ok) {
      setRooms(res.rooms);
      setAllocations(res.allocations);
      setRoutes(res.routes);
      setPasses(res.passes);
      setAllocRoomId((prev) => prev || res.rooms.find((r) => r.occupiedCount < r.capacity)?.id || '');
      setPassRouteId((prev) => prev || res.routes.find((rt) => rt.passCount < rt.capacity)?.id || '');
    } else setError(res.error);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleAddRoom(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await postCampusJson('hostel/rooms', {
      blockName,
      roomNumber,
      capacity: Math.max(1, Number(roomCap) || 2),
      monthlyFeePaise: roomFee,
    });
    setSaving(false);
    if (res.ok) {
      setRoomNumber('');
      setNotice(`Added room ${blockName.toUpperCase()}-${roomNumber.toUpperCase()}.`);
      await load();
    } else setError(res.error);
  }

  async function handleAddRoute(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await postCampusJson('transport/routes', {
      routeCode,
      name: routeName,
      capacity: Math.max(1, Number(routeCap) || 40),
      termFarePaise: routeFare,
    });
    setSaving(false);
    if (res.ok) {
      setRouteCode('');
      setRouteName('');
      setNotice(`Added transport route ${routeCode.toUpperCase()}.`);
      await load();
    } else setError(res.error);
  }

  async function handleAllocateBed(e: React.FormEvent) {
    e.preventDefault();
    if (!allocRoomId) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await postCampusJson('hostel/allocations', {
      roomId: allocRoomId,
      studentEmail: allocEmail,
      studentName: allocName,
    });
    setSaving(false);
    if (res.ok) {
      setAllocEmail('');
      setAllocName('');
      setNotice(`Allocated bed in ${res.data.blockName}-${res.data.roomNumber}.`);
      await load();
    } else setError(res.error);
  }

  async function handleVacateBed(id: string) {
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await postCampusJson(`hostel/allocations/${encodeURIComponent(id)}/vacate`, {});
    setSaving(false);
    if (res.ok) {
      setNotice('Bed vacated and room occupancy updated.');
      await load();
    } else setError(res.error);
  }

  async function handleIssuePass(e: React.FormEvent) {
    e.preventDefault();
    if (!passRouteId) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await postCampusJson('transport/passes', {
      routeId: passRouteId,
      studentEmail: passEmail,
      studentName: passName,
      boardingStop: passStop,
    });
    setSaving(false);
    if (res.ok) {
      setPassEmail('');
      setPassName('');
      setPassStop('');
      setNotice(`Issued bus pass ${res.data.passNo} on route ${res.data.routeCode}.`);
      await load();
    } else setError(res.error);
  }

  async function handleCancelPass(id: string) {
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await postCampusJson(`transport/passes/${encodeURIComponent(id)}/cancel`, {});
    setSaving(false);
    if (res.ok) {
      setNotice('Transport pass cancelled and seat released.');
      await load();
    } else setError(res.error);
  }

  return (
    <AppShell>
      <div className="ck-workspace-wrap">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <div>
            <div className="ck-label">Campus Operations · Hostel &amp; Transport</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Hostel &amp; Bus
            </h1>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button variant={tab === 'hostel' ? 'primary' : 'secondary'} onClick={() => setTab('hostel')}>
              Hostel ({rooms.length})
            </Button>
            <Button variant={tab === 'transport' ? 'primary' : 'secondary'} onClick={() => setTab('transport')}>
              Transport ({routes.length})
            </Button>
          </div>
        </div>

        {notice && <div className="ck-notice" style={{ background: 'var(--mint)' }} role="status"><span>{notice}</span></div>}
        {error && <div className="ck-notice ck-notice-warn" role="alert"><span>{error}</span></div>}

        {loading ? (
          <div className="ck-skeleton" style={{ height: 180, width: '100%' }} />
        ) : tab === 'hostel' ? (
          <div style={{ display: 'grid', gap: 16 }}>
            {isAdmin && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
                <section className="ck-card ck-card-compact">
                  <div className="ck-label">Add Hostel Room</div>
                  <form onSubmit={(e) => void handleAddRoom(e)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input className="ck-input" placeholder="Block" value={blockName} onChange={(e) => setBlockName(e.target.value)} required style={{ width: 80 }} />
                    <input className="ck-input" placeholder="Room No" value={roomNumber} onChange={(e) => setRoomNumber(e.target.value)} required style={{ width: 100 }} />
                    <input className="ck-input ck-mono-id" type="number" min={1} max={20} placeholder="Beds" value={roomCap} onChange={(e) => setRoomCap(e.target.value)} style={{ width: 70 }} />
                    <input className="ck-input ck-mono-id" placeholder="Fee (paise)" value={roomFee} onChange={(e) => setRoomFee(e.target.value)} style={{ width: 120 }} />
                    <Button variant="primary" type="submit" disabled={saving}>Add room</Button>
                  </form>
                </section>
                <section className="ck-card ck-card-compact">
                  <div className="ck-label">Allocate Bed</div>
                  <form onSubmit={(e) => void handleAllocateBed(e)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <select className="ck-select" value={allocRoomId} onChange={(e) => setAllocRoomId(e.target.value)}>
                      {rooms.map((r) => (
                        <option key={r.id} value={r.id} disabled={r.occupiedCount >= r.capacity}>
                          {r.blockName}-{r.roomNumber} ({r.occupiedCount}/{r.capacity})
                        </option>
                      ))}
                    </select>
                    <input className="ck-input" placeholder="Student name" value={allocName} onChange={(e) => setAllocName(e.target.value)} required style={{ flex: 1, minWidth: 130 }} />
                    <input className="ck-input" type="email" placeholder="Student email" value={allocEmail} onChange={(e) => setAllocEmail(e.target.value)} required style={{ flex: 1, minWidth: 150 }} />
                    <Button variant="primary" type="submit" disabled={saving || rooms.length === 0}>Allocate</Button>
                  </form>
                </section>
              </div>
            )}
            <section className="ck-card ck-card-compact">
              <div className="ck-label">Rooms ({rooms.length})</div>
              {rooms.length === 0 ? (
                <p className="ck-card-context" style={{ margin: 0 }}>No hostel rooms configured yet.</p>
              ) : (
                <div className="ck-table-wrap">
                  <table className="ck-table">
                    <thead><tr><th>Room</th><th>Type</th><th>Occupancy</th><th>Monthly Fee</th></tr></thead>
                    <tbody>
                      {rooms.map((r) => (
                        <tr key={r.id}>
                          <td className="ck-mono-id" style={{ fontWeight: 600 }}>{r.blockName}-{r.roomNumber}</td>
                          <td className="ck-mono-id">{r.roomType}</td>
                          <td><span className={r.occupiedCount < r.capacity ? 'ck-badge ck-badge-mint' : 'ck-badge ck-badge-yellow'}>{r.occupiedCount} / {r.capacity}</span></td>
                          <td className="ck-mono-id">{r.displayMonthlyFee}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            <section className="ck-card ck-card-compact">
              <div className="ck-label">{isAdmin ? 'Bed Allocations' : 'My Room Allocation'} ({allocations.length})</div>
              {allocations.length === 0 ? (
                <p className="ck-card-context" style={{ margin: 0 }}>No allocations recorded.</p>
              ) : (
                <div className="ck-table-wrap">
                  <table className="ck-table">
                    <thead><tr><th>Room</th><th>Student</th><th>Status</th>{isAdmin && <th>Action</th>}</tr></thead>
                    <tbody>
                      {allocations.map((a) => (
                        <tr key={a.id}>
                          <td className="ck-mono-id">{a.blockName}-{a.roomNumber}</td>
                          <td>{a.studentName} <span className="ck-mono-id" style={{ fontSize: '0.7rem', opacity: 0.7 }}>({a.studentEmail})</span></td>
                          <td><span className={a.status === 'ACTIVE' ? 'ck-badge ck-badge-mint' : 'ck-badge'}>{a.status}</span></td>
                          {isAdmin && (
                            <td>
                              {a.status === 'ACTIVE' ? (
                                <Button variant="secondary" disabled={saving} onClick={() => void handleVacateBed(a.id)}>
                                  Vacate
                                </Button>
                              ) : '—'}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 16 }}>
            {isAdmin && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
                <section className="ck-card ck-card-compact">
                  <div className="ck-label">Add Bus Route</div>
                  <form onSubmit={(e) => void handleAddRoute(e)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input className="ck-input ck-mono-id" placeholder="Code (R-01)" value={routeCode} onChange={(e) => setRouteCode(e.target.value)} required style={{ width: 100 }} />
                    <input className="ck-input" placeholder="Route name" value={routeName} onChange={(e) => setRouteName(e.target.value)} required style={{ flex: 1, minWidth: 150 }} />
                    <input className="ck-input ck-mono-id" type="number" min={1} max={120} placeholder="Seats" value={routeCap} onChange={(e) => setRouteCap(e.target.value)} style={{ width: 70 }} />
                    <input className="ck-input ck-mono-id" placeholder="Fare (paise)" value={routeFare} onChange={(e) => setRouteFare(e.target.value)} style={{ width: 120 }} />
                    <Button variant="primary" type="submit" disabled={saving}>Add route</Button>
                  </form>
                </section>
                <section className="ck-card ck-card-compact">
                  <div className="ck-label">Issue Bus Pass</div>
                  <form onSubmit={(e) => void handleIssuePass(e)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <select className="ck-select" value={passRouteId} onChange={(e) => setPassRouteId(e.target.value)}>
                      {routes.map((rt) => (
                        <option key={rt.id} value={rt.id} disabled={rt.passCount >= rt.capacity}>
                          {rt.routeCode} ({rt.passCount}/{rt.capacity})
                        </option>
                      ))}
                    </select>
                    <input className="ck-input" placeholder="Student name" value={passName} onChange={(e) => setPassName(e.target.value)} required style={{ flex: 1, minWidth: 120 }} />
                    <input className="ck-input" type="email" placeholder="Student email" value={passEmail} onChange={(e) => setPassEmail(e.target.value)} required style={{ flex: 1, minWidth: 140 }} />
                    <input className="ck-input" placeholder="Boarding stop" value={passStop} onChange={(e) => setPassStop(e.target.value)} required style={{ width: 130 }} />
                    <Button variant="primary" type="submit" disabled={saving || routes.length === 0}>Issue pass</Button>
                  </form>
                </section>
              </div>
            )}
            <section className="ck-card ck-card-compact">
              <div className="ck-label">Routes ({routes.length})</div>
              {routes.length === 0 ? (
                <p className="ck-card-context" style={{ margin: 0 }}>No transport routes configured yet.</p>
              ) : (
                <div className="ck-table-wrap">
                  <table className="ck-table">
                    <thead><tr><th>Route</th><th>Seats</th><th>Term Fare</th></tr></thead>
                    <tbody>
                      {routes.map((rt) => (
                        <tr key={rt.id}>
                          <td><span className="ck-mono-id" style={{ fontWeight: 700 }}>{rt.routeCode}</span> · {rt.name}</td>
                          <td><span className={rt.passCount < rt.capacity ? 'ck-badge ck-badge-mint' : 'ck-badge ck-badge-yellow'}>{rt.passCount} / {rt.capacity}</span></td>
                          <td className="ck-mono-id">{rt.displayTermFare}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            <section className="ck-card ck-card-compact">
              <div className="ck-label">{isAdmin ? 'Bus Passes' : 'My Bus Pass'} ({passes.length})</div>
              {passes.length === 0 ? (
                <p className="ck-card-context" style={{ margin: 0 }}>No transport passes issued.</p>
              ) : (
                <div className="ck-table-wrap">
                  <table className="ck-table">
                    <thead><tr><th>Pass No</th><th>Route</th><th>Student</th><th>Stop</th><th>Status</th>{isAdmin && <th>Action</th>}</tr></thead>
                    <tbody>
                      {passes.map((p) => (
                        <tr key={p.id}>
                          <td className="ck-mono-id" style={{ fontWeight: 600 }}>{p.passNo}</td>
                          <td className="ck-mono-id">{p.routeCode}</td>
                          <td>{p.studentName}</td>
                          <td>{p.boardingStop}</td>
                          <td><span className={p.status === 'ACTIVE' ? 'ck-badge ck-badge-mint' : 'ck-badge'}>{p.status}</span></td>
                          {isAdmin && (
                            <td>
                              {p.status === 'ACTIVE' ? (
                                <Button variant="secondary" disabled={saving} onClick={() => void handleCancelPass(p.id)}>
                                  Cancel
                                </Button>
                              ) : '—'}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}
